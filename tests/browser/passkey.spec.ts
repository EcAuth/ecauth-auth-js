import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, expect, type CDPSession, type Page } from '@playwright/test';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server';
import type * as EcAuthModule from '../../src/index';

/*
 * ビルドした UMD を実ブラウザと仮想認証器で動かし、送られたデータを第三者の実装
 * （@simplewebauthn/server）で検証する。EcAuth にもプラグインにも依存しない。
 */

declare const EcAuth: typeof EcAuthModule;

const ORIGIN = 'https://shop.example';
const RP_ID = 'shop.example';
const SUBJECT = 'subject-1';
const CSRF_TOKEN = 'csrf-123';
const UMD = readFileSync(
  fileURLToPath(new URL('../../dist/ecauth-auth.umd.js', import.meta.url)),
  'utf8',
);

const urls = {
  register: { optionsUrl: '/register/options', verifyUrl: '/register/verify' },
  authenticate: { optionsUrl: '/authenticate/options', verifyUrl: '/authenticate/verify' },
};

type Json = Record<string, unknown>;

/** プラグインと EcAuth の代わりをするサーバー。WebAuthn の検証はライブラリに任せる */
class RelyingParty {
  readonly credentials = new Map<string, WebAuthnCredential>();
  readonly requests: { path: string; body: Json; csrfToken?: string }[] = [];
  /** 登録時に認証器へ求める拡張。null なら応答に含めない */
  extensions: { credProps: boolean } | null = { credProps: true };
  /** 認証時に、登録済みのパスキーを allowCredentials に載せる（管理画面の動作） */
  listsCredentials = false;
  private challenge = '';

  async handle(path: string, body: Json): Promise<{ status: number; body: Json }> {
    const verification = {
      expectedChallenge: this.challenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
    };
    switch (path) {
      case urls.register.optionsUrl: {
        const { extensions: _, ...options } = await generateRegistrationOptions({
          rpName: 'Shop',
          rpID: RP_ID,
          userID: new TextEncoder().encode(SUBJECT),
          userName: 'customer@example.com',
          attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
          excludeCredentials: [...this.credentials.values()].map(({ id }) => ({ id })),
        });
        this.challenge = options.challenge;
        return {
          status: 200,
          body: { ...options, ...(this.extensions && { extensions: this.extensions }) },
        };
      }
      case urls.register.verifyUrl: {
        const { verified, registrationInfo } = await verifyRegistrationResponse({
          ...verification,
          response: body.response as RegistrationResponseJSON,
        });
        if (!verified) {
          return { status: 400, body: { error: 'invalid_request' } };
        }
        const { credential } = registrationInfo;
        this.credentials.set(credential.id, credential);
        return { status: 200, body: { success: true, credential_id: credential.id, subject: SUBJECT } };
      }
      case urls.authenticate.optionsUrl: {
        const options = await generateAuthenticationOptions({
          rpID: RP_ID,
          userVerification: 'preferred',
          allowCredentials: this.listsCredentials
            ? [...this.credentials.values()].map(({ id, transports }) => ({ id, transports }))
            : [],
        });
        this.challenge = options.challenge;
        return { status: 200, body: { ...options } };
      }
      case urls.authenticate.verifyUrl: {
        const response = body.response as AuthenticationResponseJSON;
        const credential = this.credentials.get(response.id);
        if (!credential) {
          return {
            status: 400,
            body: { error: 'unknown_credential', error_description: 'not registered' },
          };
        }
        const { verified } = await verifyAuthenticationResponse({ ...verification, response, credential });
        return verified
          ? { status: 200, body: { redirect_url: `${ORIGIN}/callback?code=abc` } }
          : { status: 400, body: { error: 'invalid_request' } };
      }
      default:
        return { status: 404, body: {} };
    }
  }

  bodyOf(path: string): Json {
    return this.requests.filter((request) => request.path === path).at(-1)!.body;
  }
}

async function openShop(page: Page, rp: RelyingParty): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: '<script src="/ecauth-auth.umd.js"></script>' });
      return;
    }
    if (pathname === '/ecauth-auth.umd.js') {
      await route.fulfill({ contentType: 'text/javascript', body: UMD });
      return;
    }
    if (request.method() !== 'POST') {
      await route.fulfill({ status: 404 });
      return;
    }
    const body = request.postDataJSON() as Json;
    rp.requests.push({ path: pathname, body, csrfToken: request.headers()['x-csrf-token'] });
    try {
      const result = await rp.handle(pathname, body);
      await route.fulfill({ status: result.status, json: result.body });
    } catch (error) {
      // 規格に合わないデータは、ライブラリが例外で知らせる
      await route.fulfill({ status: 500, json: { error: 'verification_error', error_description: String(error) } });
    }
  });
  await page.goto(`${ORIGIN}/`);
}

class Authenticator {
  constructor(
    private readonly session: CDPSession,
    private readonly authenticatorId: string,
  ) {}

  static async attach(page: Page): Promise<Authenticator> {
    const session = await page.context().newCDPSession(page);
    await session.send('WebAuthn.enable');
    const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    return new Authenticator(session, authenticatorId);
  }

  async credentials() {
    const { credentials } = await this.session.send('WebAuthn.getCredentials', {
      authenticatorId: this.authenticatorId,
    });
    return credentials;
  }
}

const test = base.extend<{ rp: RelyingParty; authenticator: Authenticator }>({
  rp: async ({}, use) => {
    await use(new RelyingParty());
  },
  authenticator: async ({ page, rp }, use) => {
    const authenticator = await Authenticator.attach(page);
    await openShop(page, rp);
    await use(authenticator);
  },
});

const register = (page: Page, options: object = {}) =>
  page.evaluate(
    (o) => EcAuth.webauthn.register(o as Parameters<typeof EcAuth.webauthn.register>[0]),
    { ...urls.register, ...options },
  );

const authenticate = (page: Page, options: object = {}) =>
  page.evaluate(
    (o) => EcAuth.webauthn.authenticate(o as Parameters<typeof EcAuth.webauthn.authenticate>[0]),
    { ...urls.authenticate, ...options },
  );

test('お客様: 登録したパスキーで、利用者を指定せずにログインできる', async ({ page, rp, authenticator }) => {
  const registered = await register(page, { csrfToken: CSRF_TOKEN });

  expect(registered.subject).toBe(SUBJECT);
  expect([...rp.credentials.keys()]).toEqual([registered.credential_id]);
  expect(rp.bodyOf(urls.register.optionsUrl)).toEqual({});
  expect(await authenticator.credentials()).toHaveLength(1);

  const result = await authenticate(page, { csrfToken: CSRF_TOKEN });

  expect(result.redirect_url).toBe(`${ORIGIN}/callback?code=abc`);
  const { response } = rp.bodyOf(urls.authenticate.verifyUrl) as { response: AuthenticationResponseJSON };
  expect(Buffer.from(response.response.userHandle!, 'base64url').toString()).toBe(SUBJECT);
  expect(rp.requests.map((request) => request.csrfToken)).toEqual(Array(4).fill(CSRF_TOKEN));
});

test('お客様: credProps の結果をサーバーに送る', async ({ page, rp, authenticator: _ }) => {
  await register(page);

  const { response } = rp.bodyOf(urls.register.verifyUrl) as { response: RegistrationResponseJSON };
  expect(response.clientExtensionResults).toEqual({ credProps: { rk: true } });
});

test('管理画面: 0.1.3 と同じ呼び方で登録・ログインできる', async ({ page, rp, authenticator: _ }) => {
  rp.extensions = null;
  rp.listsCredentials = true;

  const registered = await register(page, {
    b2bSubject: 'admin-uuid',
    deviceName: 'MacBook',
    csrfToken: CSRF_TOKEN,
  });

  expect(registered.success).toBe(true);
  expect(rp.bodyOf(urls.register.optionsUrl)).toEqual({ b2b_subject: 'admin-uuid', device_name: 'MacBook' });
  expect(rp.bodyOf(urls.register.verifyUrl)).toMatchObject({
    device_name: 'MacBook',
    response: { clientExtensionResults: {}, response: { transports: ['internal'] } },
  });
  await expect(authenticate(page)).resolves.toHaveProperty('redirect_url');
});

test('登録済みの端末では、二重に登録しない', async ({ page, rp, authenticator }) => {
  await register(page);

  const name = await page.evaluate(
    (o) => EcAuth.webauthn.register(o).then(() => 'registered', (e: Error) => e.name),
    urls.register,
  );

  expect(name).toBe('InvalidStateError');
  expect(rp.credentials.size).toBe(1);
  expect(await authenticator.credentials()).toHaveLength(1);
});

test('サーバーに無いパスキーを、端末の候補から外す', async ({ page, rp, authenticator }) => {
  const { credential_id: credentialId } = await register(page);
  rp.credentials.clear();

  const outcome = await page.evaluate(async (o) => {
    try {
      await EcAuth.webauthn.authenticate(o);
      return null;
    } catch (e) {
      if (!(e instanceof EcAuth.EcAuthError)) throw e;
      const { status, code, description, rpId, credentialId } = e;
      const signaled = await EcAuth.webauthn.signalUnknownCredential({
        rpId: rpId!,
        credentialId: credentialId!,
      });
      return { status, code, description, rpId, credentialId, signaled };
    }
  }, urls.authenticate);

  expect(outcome).toEqual({
    status: 400,
    code: 'unknown_credential',
    description: 'not registered',
    rpId: RP_ID,
    credentialId,
    signaled: true,
  });
  await expect.poll(() => authenticator.credentials()).toHaveLength(0);
});

test('README の userId で、有効なパスキーの一覧と名前を端末に伝えられる', async ({ page, authenticator }) => {
  const { credential_id: credentialId, subject } = await register(page);

  const signaled = await page.evaluate(
    async ({ rpId, subject, credentialId }) => {
      const userId = EcAuth.base64UrlEncode(new TextEncoder().encode(subject).buffer as ArrayBuffer);
      return [
        await EcAuth.webauthn.signalCurrentUserDetails({
          rpId,
          userId,
          name: 'new@example.com',
          displayName: 'New',
        }),
        await EcAuth.webauthn.signalAllAcceptedCredentials({
          rpId,
          userId,
          allAcceptedCredentialIds: [credentialId],
        }),
      ];
    },
    { rpId: RP_ID, subject: subject!, credentialId },
  );

  expect(signaled).toEqual([true, true]);
  await expect
    .poll(async () => (await authenticator.credentials()).map(({ userName }) => userName))
    .toEqual(['new@example.com']);

  // 一覧から外すと、端末の候補から消える（userId が一致していることの確認）
  await page.evaluate(
    ({ rpId, subject }) =>
      EcAuth.webauthn.signalAllAcceptedCredentials({
        rpId,
        userId: EcAuth.base64UrlEncode(new TextEncoder().encode(subject).buffer as ArrayBuffer),
        allAcceptedCredentialIds: [],
      }),
    { rpId: RP_ID, subject: subject! },
  );
  await expect.poll(() => authenticator.credentials()).toHaveLength(0);
});

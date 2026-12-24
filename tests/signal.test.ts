import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  signalUnknownCredential,
  signalAllAcceptedCredentials,
  signalCurrentUserDetails,
} from '../src/webauthn';

afterEach(() => {
  vi.unstubAllGlobals();
});

const cases = [
  {
    name: 'signalUnknownCredential',
    call: signalUnknownCredential,
    options: { rpId: 'example.com', credentialId: 'AQID' },
  },
  {
    name: 'signalAllAcceptedCredentials',
    call: signalAllAcceptedCredentials,
    options: { rpId: 'example.com', userId: 'BAUG', allAcceptedCredentialIds: ['AQID'] },
  },
  {
    name: 'signalCurrentUserDetails',
    call: signalCurrentUserDetails,
    options: { rpId: 'example.com', userId: 'BAUG', name: 'a@example.com', displayName: 'A' },
  },
];

describe.each(cases)('$name', ({ name, call, options }) => {
  const run = () => (call as (o: unknown) => Promise<boolean>)(options);

  it('should pass the options to the browser', async () => {
    const method = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('PublicKeyCredential', { [name]: method });

    await expect(run()).resolves.toBe(true);
    expect(method).toHaveBeenCalledWith(options);
  });

  it('should do nothing when WebAuthn is not available', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    await expect(run()).resolves.toBe(false);
  });

  it('should do nothing when the browser does not support the method', async () => {
    vi.stubGlobal('PublicKeyCredential', {});
    await expect(run()).resolves.toBe(false);
  });

  it('should not throw when the browser rejects', async () => {
    vi.stubGlobal('PublicKeyCredential', { [name]: vi.fn().mockRejectedValue(new Error('SecurityError')) });
    await expect(run()).resolves.toBe(false);
  });
});

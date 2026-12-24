/**
 * WebAuthn Signal API の呼び出し。端末に残ったパスキーを、サーバーの状態に合わせてもらう。
 *
 * 端末側の整理を頼むだけのもので、失敗しても認証には影響しない。そのため例外は投げず、
 * ブラウザに要求を渡せたら true、対応していないか失敗したら false を返す。
 */

export interface UnknownCredentialOptions {
  rpId: string;
  /** Base64URL */
  credentialId: string;
}

export interface AllAcceptedCredentialsOptions {
  rpId: string;
  /** user handle の Base64URL */
  userId: string;
  /** Base64URL の一覧。ここに無いパスキーは、端末の候補から消えることがある */
  allAcceptedCredentialIds: string[];
}

export interface CurrentUserDetailsOptions {
  rpId: string;
  /** user handle の Base64URL */
  userId: string;
  name: string;
  displayName: string;
}

// TypeScript の DOM 型定義は、版によって Signal API を含まない
type SignalMethod =
  | 'signalUnknownCredential'
  | 'signalAllAcceptedCredentials'
  | 'signalCurrentUserDetails';

async function signal(method: SignalMethod, options: object): Promise<boolean> {
  try {
    const target = (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential as
      | Partial<Record<SignalMethod, (options: object) => Promise<void>>>
      | undefined;
    if (typeof target?.[method] !== 'function') {
      return false;
    }
    await target[method](options);
    return true;
  } catch {
    return false;
  }
}

/**
 * サーバーに登録が無いパスキーを、端末の候補から外してもらう。
 * サーバーが unknown_credential を返したときだけ呼ぶこと。
 */
export function signalUnknownCredential(options: UnknownCredentialOptions): Promise<boolean> {
  return signal('signalUnknownCredential', options);
}

/**
 * ユーザーの有効なパスキーの一覧を端末に伝える。一覧が不完全だと有効なパスキーまで消えうる。
 */
export function signalAllAcceptedCredentials(options: AllAcceptedCredentialsOptions): Promise<boolean> {
  return signal('signalAllAcceptedCredentials', options);
}

/**
 * パスキーに表示される名前の変更を端末に伝える。
 */
export function signalCurrentUserDetails(options: CurrentUserDetailsOptions): Promise<boolean> {
  return signal('signalCurrentUserDetails', options);
}

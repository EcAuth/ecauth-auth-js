export interface EcAuthErrorDetails {
  status: number;
  code?: string;
  description?: string;
  rpId?: string;
  credentialId?: string;
}

/**
 * サーバーがエラーを返したときに投げる例外。
 *
 * ブラウザのダイアログで起きた例外（NotAllowedError など）は包まず、そのまま投げる。
 */
export class EcAuthError extends Error {
  /** HTTP ステータスコード */
  readonly status: number;
  /** サーバーが返した error の値（例: unknown_credential）。読み取れなければ undefined */
  readonly code?: string;
  /** サーバーが返した error_description の値 */
  readonly description?: string;
  /** 認証の検証に失敗したときの RP ID。signalUnknownCredential に渡せる */
  readonly rpId?: string;
  /** 認証の検証に失敗したときのクレデンシャル ID（Base64URL）。signalUnknownCredential に渡せる */
  readonly credentialId?: string;

  constructor(message: string, details: EcAuthErrorDetails) {
    super(message);
    this.name = 'EcAuthError';
    this.status = details.status;
    this.code = details.code;
    this.description = details.description;
    this.rpId = details.rpId;
    this.credentialId = details.credentialId;
  }
}

/**
 * 失敗したレスポンスから EcAuthError を作る。本文が JSON でなくても例外は投げない。
 */
export async function createResponseError(
  message: string,
  response: Response,
  context: Pick<EcAuthErrorDetails, 'rpId' | 'credentialId'> = {},
): Promise<EcAuthError> {
  let body: { error?: unknown; error_description?: unknown } | null = null;
  try {
    body = await response.json();
  } catch {
    // HTML のエラーページなど。status だけで判断してもらう
  }
  return new EcAuthError(`${message}: ${response.status}`, {
    status: response.status,
    code: typeof body?.error === 'string' ? body.error : undefined,
    description: typeof body?.error_description === 'string' ? body.error_description : undefined,
    ...context,
  });
}

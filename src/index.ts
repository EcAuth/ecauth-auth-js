export { base64UrlEncode, base64UrlDecode } from './base64url';
export { EcAuthError } from './error';
export * as webauthn from './webauthn';
export type {
  AuthenticateOptions,
  AuthenticateResult,
  RegisterOptions,
  RegisterResult,
} from './webauthn';
export type {
  UnknownCredentialOptions,
  AllAcceptedCredentialsOptions,
  CurrentUserDetailsOptions,
} from './signal';

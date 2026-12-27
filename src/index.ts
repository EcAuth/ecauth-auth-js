export { base64UrlEncode, base64UrlDecode } from './base64url';
export { EcAuthError } from './error';
export * as webauthn from './webauthn';
export * as ui from './ui';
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
export type { NoticeKind, PlaceAnchor, PlaceOptions, Tone } from './ui';

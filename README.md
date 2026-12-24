# @ecauth/auth-js

EcAuth client-side authentication library (WebAuthn, PKCE).

## Installation

```bash
npm install @ecauth/auth-js
```

## Usage

### ESM (admin passkeys, B2B)

```javascript
import { webauthn } from '@ecauth/auth-js';

// Authenticate with passkey
const result = await webauthn.authenticate({
  optionsUrl: '/v1/b2b/passkey/authenticate/options',
  verifyUrl: '/v1/b2b/passkey/authenticate/verify',
  csrfToken: 'your-csrf-token',
});

// Register a passkey
const regResult = await webauthn.register({
  optionsUrl: '/v1/b2b/passkey/register/options',
  verifyUrl: '/v1/b2b/passkey/register/verify',
  b2bSubject: 'user-uuid',
  csrfToken: 'your-csrf-token',
});
```

### Customer passkeys (B2C)

`optionsUrl` and `verifyUrl` are endpoints on your own server. Your server adds the client secret and
the customer ID, then calls the EcAuth API.

```javascript
// Register: b2bSubject is not needed. The result also has the EcAuth subject if your server returns it.
const { credential_id, subject } = await webauthn.register({
  optionsUrl: '/passkey/register/options',
  verifyUrl: '/passkey/register/verify',
  csrfToken: 'your-csrf-token',
});
```

### Error handling

When the server returns an error, `authenticate` and `register` throw an `EcAuthError`. Errors from the
browser dialog, such as `NotAllowedError` on cancel, are thrown as they are.

| Property | Description |
|----------|-------------|
| `status` | HTTP status code |
| `code` | `error` in the response body, such as `unknown_credential`. `undefined` if the body is not JSON |
| `description` | `error_description` in the response body |
| `rpId`, `credentialId` | Set only when verification fails in `authenticate` |

```javascript
try {
  await webauthn.authenticate({ optionsUrl, verifyUrl });
} catch (error) {
  if (error.code === 'unknown_credential') {
    // The passkey is not registered on the server, so ask the device to stop offering it
    await webauthn.signalUnknownCredential({ rpId: error.rpId, credentialId: error.credentialId });
  }
}
```

### Signal API

`signalUnknownCredential`, `signalAllAcceptedCredentials` and `signalCurrentUserDetails` ask the device to
keep its passkeys in sync with the server. They never throw. They resolve to `false` if the browser does
not support them or the call fails.

`userId` is the Base64URL of the user handle. For EcAuth, that is the bytes of the subject:

```javascript
import { base64UrlEncode } from '@ecauth/auth-js';

const userId = base64UrlEncode(new TextEncoder().encode(subject).buffer);
```

Pass every valid passkey to `signalAllAcceptedCredentials`. The device may hide the ones you leave out.

### UMD (script tag)

```html
<script src="ecauth-auth.umd.js"></script>
<script>
  EcAuth.webauthn.authenticate({
    optionsUrl: '/v1/b2b/passkey/authenticate/options',
    verifyUrl: '/v1/b2b/passkey/authenticate/verify',
    csrfToken: 'your-csrf-token',
  });
</script>
```

## License

LGPL-2.1-or-later

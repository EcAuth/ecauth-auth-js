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

## UI components

`ecauth-auth.css` and `EcAuth.ui` give passkey screens one look that fits into any shop design.
Markup and wording stay in your templates. The stylesheet only styles the classes below, and
`EcAuth.ui` only changes the state of your elements.

```html
<link rel="stylesheet" href="ecauth-auth.css">

<div class="ecauth-ui" id="passkey-login">
  <div class="ecauth-ui-divider">or</div>
  <button type="button" class="ecauth-ui-button ecauth-ui-button--block" id="passkey-button">Sign in with a passkey</button>
  <div id="passkey-message" role="alert" hidden></div>
</div>
<script src="ecauth-auth.umd.js"></script>
<script>
  const root = document.getElementById('passkey-login');
  const button = document.getElementById('passkey-button');
  const message = document.getElementById('passkey-message');

  EcAuth.ui.place(root, { slot: 'login', anchors: [{ target: 'form button[type="submit"]' }] });
  EcAuth.ui.applyTone(root);
  root.hidden = !EcAuth.ui.isSupported();

  button.addEventListener('click', async () => {
    EcAuth.ui.setBusy(button, true, 'Signing in');
    EcAuth.ui.hideNotice(message);
    try {
      const result = await EcAuth.webauthn.authenticate({ optionsUrl, verifyUrl });
      location.href = result.redirect_url;
    } catch (error) {
      EcAuth.ui.setBusy(button, false);
      EcAuth.ui.showNotice(message, 'error', EcAuth.ui.describeError(error, messages));
    }
  });
</script>
```

### How it fits into a shop

- Text, fonts and outline buttons inherit the colour and font of the page. They follow light and dark themes.
  Call `applyTone()` on every root: a parent may set a text colour that is unreadable on its own background.
- Notices (`ecauth-ui-notice`) carry their own background and text colour, so they stay readable on any page.
- Every rule is a single class selector. Element selectors of a theme (`button { ... }`) do not break it,
  and a shop overrides it by adding one more class (`.my-shop .ecauth-ui-button { ... }`).
- Set these custom properties on `:root` or `body` to adjust it without writing selectors:

| Property | Default | Used for |
|----|----|----|
| `--ecauth-radius` | `4px` | Corner radius |
| `--ecauth-border-color` | `rgba(128, 128, 128, 0.55)` | Panels, list items and dividers |
| `--ecauth-accent` | `#1f2328` (`#f2f2f2` on dark pages) | Background of `ecauth-ui-button--primary` |
| `--ecauth-accent-contrast` | `#fff` (`#1f2328` on dark pages) | Text of `ecauth-ui-button--primary` |

A shop can decide where a part goes by putting `<div data-ecauth-slot="login"></div>` in its template.
`place()` prefers the slot over its anchors.

### Classes

| Class | Element |
|----|----|
| `ecauth-ui` | Root of every part. Required |
| `ecauth-ui-button`, `--block`, `--primary` | Buttons. Use `--primary` for the single main action of a screen only |
| `ecauth-ui-divider` | "or" between the password form and the passkey button |
| `ecauth-ui-notice`, `--error`, `--success` | Messages. Without a modifier it is a neutral note |
| `ecauth-ui-stack` | Stacks buttons vertically with a gap |
| `ecauth-ui-narrow` (`--center`), `ecauth-ui-inset` | Limit the width to 420px in a wide column (optionally centred); side padding for edge-to-edge themes |
| `ecauth-ui-panel`, `ecauth-ui-title`, `ecauth-ui-text`, `ecauth-ui-hint`, `ecauth-ui-account`, `ecauth-ui-link` | A boxed block and its text |
| `ecauth-ui-choice` | A checkbox with its label in a box |
| `ecauth-ui-label`, `ecauth-ui-input` | A form field |
| `ecauth-ui-list`, `ecauth-ui-item`, `ecauth-ui-item-body`, `ecauth-ui-item-name`, `ecauth-ui-item-meta` | List of passkeys |
| `ecauth-ui-confirm`, `ecauth-ui-actions` | In-page confirmation |
| `ecauth-ui-steps`, `ecauth-ui-step` | Steps. Mark the current one with `aria-current="step"` |
| `ecauth-ui-icon` | Passkey icon. See below |

Use `<div>` rather than `<p>` for text, so that paragraph rules of a theme do not reach it.

### Functions

| Function | What it does |
|----|----|
| `isSupported()` | `true` on an HTTPS page of a browser that supports passkeys |
| `setBusy(button, busy, busyLabel?)` | Disables the button, shows a spinner and swaps the label. Restores the content, icons included, with `busy = false` |
| `showNotice(element, kind, text)` / `hideNotice(element)` | Shows `text` as `'error'`, `'success'` or `'info'`. Put `role="alert"` or `role="status"` on the element yourself |
| `describeError(error, messages)` | Picks the message for a failure: `cancelled`, `already_registered`, the server's `error` code, `too_many_requests` (429), `payment_required` (402), then `error` |
| `place(element, { slot, anchors })` | Moves a part to the shop's slot, or next to the first anchor found. Returns `false` and leaves it in place if none exists. A slot or an anchor that is the part itself, or inside it, is skipped |
| `applyTone(root)` | Finds the background the root sits on (translucent backgrounds are blended, `oklch()` and `color()` are read too), writes `data-ecauth-tone="dark"` (light page) or `"light"` (dark page) on it, whichever of the two stands out more, and returns the value. Call it again after the page changes its colours: it undoes its own correction first. If the inherited text colour is unreadable on that background, it also sets a readable colour on the root. Filled buttons (`ecauth-ui-button--primary`) in the root get the same attribute for their own fill, so an icon inside follows the button, not the page |
| `confirm(panel)` | Shows a hidden panel that has `[data-ecauth-confirm]` and `[data-ecauth-cancel]` buttons and resolves to the answer. Escape cancels. Calling it again for a panel that is still waiting resolves the earlier call to `false` |

### Passkey icon

This package does not ship the passkey icon. It is a trademark of FIDO Alliance, Inc., and you get it from
the FIDO Alliance under its usage agreement. Its colour must not be changed, so put both the black and the
white file in the button and let `applyTone()` choose one:

```html
<button type="button" class="ecauth-ui-button">
  <img class="ecauth-ui-icon" data-ecauth-tone="dark" src="passkey-black.svg" alt="">
  <img class="ecauth-ui-icon" data-ecauth-tone="light" src="passkey-white.svg" alt="">
  Sign in with a passkey
</button>
```

## License

LGPL-2.1-or-later

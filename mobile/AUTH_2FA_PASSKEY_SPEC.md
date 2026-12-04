# Mobile UI Specification: Mandatory TOTP 2FA & Passkey (WebAuthn) Support

> **Audience:** AI coding agent implementing authentication UI and API integration in `mobile/`.
> **Backend reference:** `server/auth.py`

---

## 1. Overview & Invariants

1. **TOTP 2FA is mandatory for every user** and **cannot be disabled** (`POST /auth/2fa/disable` always returns `403`).
2. **Three JWT scopes exist on the backend:**
   - `totp_setup` (15 min TTL): Returned when `requires_2fa_setup: true`. Can **only** call `POST /auth/2fa/setup` and `POST /auth/2fa/confirm`.
   - `2fa_pending` (5 min TTL, **single-use**): Returned as `challenge_token` when `requires_2fa: true`. Can **only** call `POST /auth/2fa/verify` and `POST /auth/2fa/recover`. Consumed on success or superseded by a new `/auth/login` call.
   - `access` (1 hour TTL): Full authenticated session token. Required for all app endpoints and passkey registration.
3. **Passkey login** is an alternative to password login on the login screen. When a user with TOTP enabled logs in via passkey, the backend issues a full `access` token directly—**no password or TOTP code is prompted**.
4. **Lockout rules:**
   - **5 failed TOTP attempts** (`429`) lock TOTP verification until the user resets 2FA using one of their **10 four-word recovery codes** (`POST /auth/2fa/recover`).
   - **5 failed recovery code attempts** (`429`) permanently lock recovery.
5. **Security & storage:**
   - Store only the final `access` token in `expo-secure-store` (if persisting sessions). Keep `challenge_token` and `totp_setup` tokens in React state only (never persist them to disk).
   - Never log passwords, TOTP secrets, recovery codes, or tokens.
   - Keep all user-facing strings in **Romanian**, matching `mobile/src/AuthScreen.tsx` and `mobile/src/authApi.ts`.

---

## 2. State Machine

```mermaid
flowchart TD
    LoginScreen["Login Screen (Password or Passkey)"]
    PasskeyLogin["POST /auth/passkey/login/begin -> OS Prompt -> /finish"]
    PasswordLogin["POST /auth/login"]

    LoginScreen -->|"Passkey button"| PasskeyLogin
    LoginScreen -->|"Password submit"| PasswordLogin

    PasskeyLogin -->|"requires_2fa_setup: false"| Authenticated["Authenticated (access_token)"]
    PasskeyLogin -->|"requires_2fa_setup: true"| Setup2FA

    PasswordLogin -->|"requires_2fa_setup: true"| Setup2FA["Mandatory TOTP Setup Screen"]
    PasswordLogin -->|"requires_2fa: true"| Verify2FA["TOTP Verification Screen"]

    Verify2FA -->|"6-digit code -> /auth/2fa/verify"| Authenticated
    Verify2FA -->|"429 locked or lost authenticator"| Recover2FA["Recovery Code Screen"]
    Recover2FA -->|"4-word code -> /auth/2fa/recover"| Setup2FA

    Setup2FA -->|"QR/secret -> /2fa/setup -> /2fa/confirm"| RecoveryCodesModal["Display 10 Recovery Codes (must acknowledge)"]
    RecoveryCodesModal -->|"User confirms saved"| Authenticated

    Authenticated -->|"Security Settings"| RegisterPasskey["Add Passkey (/passkey/register/begin -> OS -> /finish)"]
```

---

## 3. Backend API Contract

All endpoints are prefixed with `${EXPO_PUBLIC_API_URL}/auth`. Use `Accept: application/json` and `Content-Type: application/json`.

### Shared Types
```ts
export type TokenResponse = {
  access_token: string | null;
  token_type: 'bearer';
  requires_2fa: boolean;
  requires_2fa_setup: boolean;
  challenge_token: string | null;
};
```

### 3.1 Password Login
* **`POST /auth/login`**
* **Body:** `{ username: string, password: string }`
* **Responses:**
  * `200` `TokenResponse`:
    * If `requires_2fa_setup === true`: `access_token` is a `totp_setup` token → navigate to **Mandatory TOTP Setup**.
    * If `requires_2fa === true`: `challenge_token` is a single-use `2fa_pending` token → navigate to **TOTP Verification**.
  * `401`: Invalid username or password.

### 3.2 Mandatory TOTP Setup
* **`POST /auth/2fa/setup`**
  * **Header:** `Authorization: Bearer <totp_setup_token>`
  * **Response `200`:** `{ secret: string, otpauth_uri: string }`
  * **Response `400`:** 2FA already enabled.
* **`POST /auth/2fa/confirm`**
  * **Header:** `Authorization: Bearer <totp_setup_token>`
  * **Body:** `{ code: string }` *(6 numeric digits)*
  * **Response `200`:** `{ totp_enabled: true, recovery_codes: string[], access_token: string, token_type: "bearer" }`
  * **Response `401`:** Invalid 6-digit code (user can retry; setup does not lock out).

### 3.3 TOTP Login Verification & Recovery
* **`POST /auth/2fa/verify`**
  * **Body:** `{ challenge_token: string, code: string }` *(6 numeric digits)*
  * **Response `200`:** `TokenResponse` with full `access_token` (`requires_2fa: false`, `requires_2fa_setup: false`).
  * **Response `401`:** Invalid code (or expired/already-used `challenge_token`).
  * **Response `429`:** TOTP locked after 5 failed attempts → prompt user to switch to **Recovery Code** flow.
* **`POST /auth/2fa/recover`**
  * **Body:** `{ challenge_token: string, recovery_code: string }` *(4 hyphen-separated words, e.g. `amber-falcon-river-stone`)*
  * **Response `200`:** `TokenResponse` with `requires_2fa_setup: true` and `access_token` (`totp_setup` scope) → **must route to Mandatory TOTP Setup** to re-enroll.
  * **Response `401`:** Invalid recovery code (or expired/used `challenge_token`).
  * **Response `429`:** Permanently locked after 5 failed recovery attempts → show permanent lockout error.

### 3.4 Passkey (WebAuthn) Registration *(requires authenticated `access` token)*
* **`POST /auth/passkey/register/begin`**
  * **Header:** `Authorization: Bearer <access_token>`
  * **Response `200`:** WebAuthn `PublicKeyCredentialCreationOptions` JSON (pass to native passkey `create()`).
  * **Response `401` / `403`:** Missing/expired token or TOTP not enabled.
* **`POST /auth/passkey/register/finish`**
  * **Header:** `Authorization: Bearer <access_token>`
  * **Body:** `{ credential: object, name?: string }` *(the attestation object returned by native `create()`, plus optional device label up to 64 chars)*
  * **Response `200`:** `{ credential_id: string, name: string | null }`
  * **Response `400` / `401` / `409`:** Invalid attestation, expired/reused challenge, or duplicate credential.

### 3.5 Passkey (WebAuthn) Login *(public)*
* **`POST /auth/passkey/login/begin`**
  * **Body (optional):** `{ username?: string }` *(if `username` is provided, server returns `allowCredentials` for that user; if omitted, uses discoverable passkey)*
  * **Response `200`:** WebAuthn `PublicKeyCredentialRequestOptions` JSON (pass to native passkey `get()`).
* **`POST /auth/passkey/login/finish`**
  * **Body:** `{ credential: object }` *(the assertion object returned by native `get()`)*
  * **Response `200`:** `TokenResponse`:
    * Normally returns full `access_token` (`requires_2fa: false`, `requires_2fa_setup: false`).
    * If `requires_2fa_setup === true`, route to **Mandatory TOTP Setup**.
  * **Response `401`:** Unknown passkey, failed signature/UV check, or expired/reused challenge.

---

## 4. UI Implementation Requirements

### 4.1 Refactor `mobile/src/authApi.ts`
* Replace `login(credentials): Promise<string>` with `login(credentials): Promise<TokenResponse>`.
* Add typed API functions:
  * `setupTotp(setupToken: string)`
  * `confirmTotp(setupToken: string, code: string)`
  * `verifyTotpLogin(challengeToken: string, code: string)`
  * `recoverTotpLogin(challengeToken: string, recoveryCode: string)`
  * `registerPasskeyBegin(accessToken: string)` / `registerPasskeyFinish(accessToken: string, credential: unknown, name?: string)`
  * `loginPasskeyBegin(username?: string)` / `loginPasskeyFinish(credential: unknown)`
* Preserve the 12-second `AbortController` timeout and clear Romanian error messages for `401`, `403`, `409`, `422`, and `429`.

### 4.2 Update `mobile/src/AuthScreen.tsx`
* **Login mode:**
  * Add a secondary **"Autentificare cu Passkey"** button below the primary submit button.
  * When `username` is filled in, pass it to `loginPasskeyBegin(username)`; if empty, call `loginPasskeyBegin()` for discoverable passkey selection.
  * On `login()` response:
    * `requires_2fa_setup === true` → transition to **TOTP Setup view** with `access_token` (`totp_setup` token).
    * `requires_2fa === true` → transition to **2FA Verify view** with `challenge_token`.
* **Register mode:**
  * After `POST /auth/register` succeeds, keep prefilling `username` and switching to login (or auto-login and immediately enter **TOTP Setup view**).

### 4.3 New Views / Components (match `AuthUI.tsx` styling & `authColors`)
1. **TOTP Setup View:**
   * Automatically calls `POST /auth/2fa/setup` on mount using the `totp_setup` token.
   * Renders `otpauth_uri` as a QR code (e.g. `react-native-qrcode-svg`) + a copyable `secret` field + an "Open Authenticator" button (`Linking.openURL(otpauth_uri)`).
   * Provides a 6-digit numeric `TextInput` (`keyboardType="number-pad"`, `maxLength={6}`, `textContentType="oneTimeCode"`).
   * On `POST /auth/2fa/confirm` success, **must display the 10 `recovery_codes`** in a readable grid/list with a "Copy all" button and a mandatory confirmation checkbox/button before calling `onAuthenticated(access_token)`.
2. **TOTP Verify View:**
   * 6-digit numeric input submitting to `POST /auth/2fa/verify` with `challenge_token`.
   * Keep `requestInProgress` lock to prevent duplicate submissions (challenge tokens and TOTP steps are single-use).
   * Show a **"Folosește un cod de recuperare"** link that switches to the Recovery Code input.
   * If `429` is returned, disable the 6-digit TOTP input and direct the user to the Recovery Code input.
3. **Recovery Code View:**
   * Text input for the 4-word code (`autoCapitalize="none"`, `autoCorrect={false}`) submitting to `POST /auth/2fa/recover`.
   * On `200`, use the returned `totp_setup` `access_token` to immediately enter **TOTP Setup View** (so the user re-enrolls 2FA).
   * On `429`, display a permanent lockout message.
4. **Post-Login Passkey Management (Authenticated Area):**
   * Provide a **"Adaugă Passkey"** action in account/security settings (only accessible after `onAuthenticated(accessToken)`).
   * Calls `registerPasskeyBegin` → native passkey `create()` → `registerPasskeyFinish`, and shows confirmation.
   * Do **not** render any "Disable 2FA" toggle/button, as TOTP is mandatory.

---

## 5. Mobile Packages & Native Configuration

* **TOTP Setup UI:** `react-native-qrcode-svg` + `react-native-svg` (already installed) + `expo-clipboard`.
* **Passkeys:** Requires native OS APIs (not supported in Expo Go; requires an Expo development build / `expo prebuild`):
  * Install a React Native WebAuthn/Passkey library (e.g. `react-native-passkey`).
  * Configure **Associated Domains** (`webcredentials:<WEBAUTHN_RP_ID>`) on iOS in `app.json` and **Digital Asset Links** (`assetlinks.json`) on Android, matching `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGIN` on the backend.
  * Handle user cancellation of the OS passkey prompt gracefully without showing a crash or generic server error.

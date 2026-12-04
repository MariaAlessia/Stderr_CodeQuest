import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import nacl from 'tweetnacl';

type Credentials = { username: string; password: string };

function apiUrl() {
  const url = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!url || !/^https?:\/\/[^/]+/.test(url)) {
    throw new Error('Configureaza adresa serverului in EXPO_PUBLIC_API_URL.');
  }
  if (!__DEV__ && !url.startsWith('https://')) {
    throw new Error('Serverul trebuie sa foloseasca HTTPS.');
  }
  return url;
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function registrationKeys(url: string, username: string) {
  try {
    const account = await digestStringAsync(CryptoDigestAlgorithm.SHA256, `${url}\n${username.toLowerCase()}`);
    const storageKey = `stderr.auth.keys.${account}`;
    const options = { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY };
    const stored = await getItemAsync(storageKey, options);
    const encryptionKeyLength = nacl.box.secretKeyLength;
    const seedLength = encryptionKeyLength + nacl.sign.seedLength;
    let bytes: Uint8Array;

    if (stored === null) {
      bytes = await getRandomBytesAsync(seedLength);
      // Save before sending the public keys so a retry can reuse the same pair.
      await setItemAsync(storageKey, toHex(bytes), options);
    } else {
      const pairs = stored.match(/[\da-f]{2}/g);
      if (stored.length !== seedLength * 2 || pairs?.length !== seedLength) {
        throw new Error('Invalid stored key material');
      }
      bytes = Uint8Array.from(pairs, pair => Number.parseInt(pair, 16));
    }

    return {
      public_key: toHex(nacl.box.keyPair.fromSecretKey(bytes.subarray(0, encryptionKeyLength)).publicKey),
      signing_key: toHex(nacl.sign.keyPair.fromSeed(bytes.subarray(encryptionKeyLength)).publicKey),
    };
  } catch {
    throw new Error('Cheile contului nu au putut fi pregatite pe acest dispozitiv.');
  }
}

export async function register(credentials: Credentials): Promise<string> {
  const url = apiUrl();
  const keys = await registrationKeys(url, credentials.username);
  const payload = { ...credentials, ...keys };
  const user = await postAuth(url, 'register', payload);
  if (typeof user?.id !== 'number' || typeof user?.username !== 'string') {
    throw new Error('Inregistrarea nu a fost confirmata de server.');
  }
  return user.username;
}

type AuthPath =
  | 'register' | 'login'
  | '2fa/setup' | '2fa/confirm' | '2fa/verify' | '2fa/recover'
  | 'passkey/register/begin' | 'passkey/register/finish'
  | 'passkey/login/begin' | 'passkey/login/finish';

export type TokenResponse = {
  access_token: string | null;
  token_type: 'bearer';
  requires_2fa: boolean;
  requires_2fa_setup: boolean;
  challenge_token: string | null;
};
export type TotpSetup = { secret: string; otpauth_uri: string };
export type TotpConfirmation = { totp_enabled: true; recovery_codes: string[]; access_token: string; token_type: 'bearer' };
export type PasskeyOptions = Record<string, unknown> & { challenge: string };

export class AuthApiError extends Error {
  constructor(message: string, readonly status: number, readonly expired: boolean = false) {
    super(message);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function statusError(path: AuthPath, status: number, detail: unknown) {
  const expired = status === 401 && typeof detail === 'string' && /expired|already used|invalid token scope/i.test(detail);
  if (expired) return new AuthApiError('Sesiunea a expirat sau a fost deja folosita. Reia autentificarea.', status, true);

  const message = {
    400: 'Cererea nu a putut fi finalizata. Reia pasul si incearca din nou.',
    401: path === 'login' ? 'Numele de utilizator sau parola este incorecta.'
      : path === '2fa/recover' ? 'Codul de recuperare este incorect.'
      : path === '2fa/verify' || path === '2fa/confirm' ? 'Codul de verificare este incorect.'
      : 'Autentificarea nu a fost confirmata.',
    403: 'Contul nu poate efectua aceasta actiune. Verifica daca 2FA este activa.',
    409: path === 'register' ? 'Acest nume de utilizator este deja folosit.' : 'Aceasta cheie de acces este deja adaugata.',
    422: 'Verifica datele introduse si incearca din nou.',
    429: path === '2fa/recover' ? 'Recuperarea a fost blocata permanent. Contacteaza echipa de suport.'
      : path === '2fa/verify' ? 'Verificarea este blocata. Foloseste un cod de recuperare.'
      : 'Prea multe incercari. Incearca mai tarziu.',
  } as Record<number, string>;
  return new AuthApiError(message[status] ?? 'Serverul nu a putut procesa cererea. Incearca din nou.', status);
}

async function postAuth(url: string, path: AuthPath, payload: object = {}, bearer?: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch(`${url}/auth/${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).catch(() => {
      throw new Error('Serverul nu raspunde. Verifica daca backend-ul este pornit si accesibil.');
    });

    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw statusError(path, response.status, isObject(body) ? body.detail : undefined);
    if (!isObject(body)) throw new Error('Serverul a trimis un raspuns neasteptat.');
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

function readToken(response: Record<string, unknown>): TokenResponse {
  const { access_token, token_type, requires_2fa, requires_2fa_setup, challenge_token } = response;
  const validPhase = requires_2fa
    ? !requires_2fa_setup && access_token === null && isNonEmptyString(challenge_token)
    : challenge_token === null && isNonEmptyString(access_token);
  if (token_type !== 'bearer' || typeof requires_2fa !== 'boolean'
    || typeof requires_2fa_setup !== 'boolean' || !validPhase
    || (access_token !== null && typeof access_token !== 'string')
    || (challenge_token !== null && typeof challenge_token !== 'string')) {
    throw new Error('Serverul a trimis un raspuns de autentificare invalid.');
  }
  return { access_token, token_type, requires_2fa, requires_2fa_setup, challenge_token };
}

export async function login(credentials: Credentials): Promise<TokenResponse> {
  const result = readToken(await postAuth(apiUrl(), 'login', credentials));
  if (!result.requires_2fa && !result.requires_2fa_setup) {
    throw new Error('Serverul trebuie sa confirme pasul obligatoriu de 2FA.');
  }
  return result;
}

export async function setupTotp(setupToken: string): Promise<TotpSetup> {
  const { secret, otpauth_uri } = await postAuth(apiUrl(), '2fa/setup', {}, setupToken);
  if (!isNonEmptyString(secret) || !isNonEmptyString(otpauth_uri) || !otpauth_uri.startsWith('otpauth://totp/')) {
    throw new Error('Configurarea 2FA primita de la server este invalida.');
  }
  return { secret, otpauth_uri };
}

export async function confirmTotp(setupToken: string, code: string): Promise<TotpConfirmation> {
  const { totp_enabled, recovery_codes, access_token, token_type } = await postAuth(apiUrl(), '2fa/confirm', { code }, setupToken);
  if (totp_enabled !== true || token_type !== 'bearer' || !isNonEmptyString(access_token)
    || !Array.isArray(recovery_codes) || recovery_codes.length !== 10 || !recovery_codes.every(isNonEmptyString)) {
    throw new Error('Activarea 2FA nu a fost confirmata complet. Reia autentificarea daca problema persista.');
  }
  return { totp_enabled, recovery_codes, access_token, token_type };
}

export async function verifyTotpLogin(challengeToken: string, code: string): Promise<TokenResponse> {
  const result = readToken(await postAuth(apiUrl(), '2fa/verify', { challenge_token: challengeToken, code }));
  if (result.requires_2fa || result.requires_2fa_setup || !result.access_token) {
    throw new Error('Verificarea 2FA nu a acordat acces.');
  }
  return result;
}

export async function recoverTotpLogin(challengeToken: string, recoveryCode: string): Promise<TokenResponse> {
  const result = readToken(await postAuth(apiUrl(), '2fa/recover', { challenge_token: challengeToken, recovery_code: recoveryCode }));
  if (!result.requires_2fa_setup || !result.access_token) {
    throw new Error('Recuperarea trebuie urmata de configurarea 2FA.');
  }
  return result;
}

function readPasskeyOptions(response: Record<string, unknown>): PasskeyOptions {
  const { challenge } = response;
  if (!isNonEmptyString(challenge)) throw new Error('Cererea Passkey de la server este invalida.');
  return { ...response, challenge };
}

export async function registerPasskeyBegin(accessToken: string): Promise<PasskeyOptions> {
  return readPasskeyOptions(await postAuth(apiUrl(), 'passkey/register/begin', {}, accessToken));
}

export async function registerPasskeyFinish(accessToken: string, credential: unknown, name?: string) {
  const { credential_id, name: registeredName } = await postAuth(apiUrl(), 'passkey/register/finish', { credential, name }, accessToken);
  if (!isNonEmptyString(credential_id) || (registeredName !== null && typeof registeredName !== 'string')) {
    throw new Error('Adaugarea cheii de acces nu a fost confirmata.');
  }
  return { credential_id, name: registeredName };
}

export async function loginPasskeyBegin(username?: string): Promise<PasskeyOptions> {
  return readPasskeyOptions(await postAuth(apiUrl(), 'passkey/login/begin', { username }));
}

export async function loginPasskeyFinish(credential: unknown): Promise<TokenResponse> {
  const result = readToken(await postAuth(apiUrl(), 'passkey/login/finish', { credential }));
  if (result.requires_2fa) throw new Error('Serverul a trimis o verificare neasteptata pentru Passkey.');
  return result;
}

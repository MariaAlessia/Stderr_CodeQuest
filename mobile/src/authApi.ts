import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import nacl from 'tweetnacl';

type Credentials = { username: string; password: string };

function apiUrl() {
  const url = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!url || !/^https?:\/\/[^/]+/.test(url)) {
    throw new Error('Configurează adresa serverului în EXPO_PUBLIC_API_URL.');
  }
  if (!__DEV__ && !url.startsWith('https://')) {
    throw new Error('Serverul trebuie să folosească HTTPS.');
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
    throw new Error('Cheile contului nu au putut fi pregătite pe acest dispozitiv.');
  }
}

async function postAuth(url: string, path: 'register' | 'login', payload: Credentials) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch(`${url}/auth/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).catch(() => {
      throw new Error('Serverul nu răspunde. Verifică dacă backend-ul este pornit și accesibil.');
    });

    if (!response.ok) {
      switch (response.status) {
        case 401: throw new Error('Numele de utilizator sau parola este incorectă.');
        case 409: throw new Error('Acest nume de utilizator este deja folosit.');
        case 422: throw new Error('Verifică numele de utilizator și parola.');
        default: throw new Error('Serverul nu a putut procesa cererea. Încearcă din nou.');
      }
    }

    return await response.json().catch(() => {
      throw new Error('Serverul a trimis un răspuns neașteptat.');
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function register(credentials: Credentials): Promise<string> {
  const url = apiUrl();
  const keys = await registrationKeys(url, credentials.username);
  const payload = { ...credentials, ...keys };
  const user = await postAuth(url, 'register', payload);
  if (typeof user?.id !== 'number' || typeof user?.username !== 'string') {
    throw new Error('Înregistrarea nu a fost confirmată de server.');
  }
  return user.username;
}

export async function login(credentials: Credentials): Promise<string> {
  const token = await postAuth(apiUrl(), 'login', credentials);
  if (typeof token?.access_token !== 'string' || !token.access_token || token.token_type !== 'bearer') {
    throw new Error('Serverul nu a confirmat autentificarea.');
  }
  return token.access_token;
}

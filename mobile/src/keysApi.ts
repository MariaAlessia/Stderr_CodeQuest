import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import {
  createKeyPackage,
  generateIdentity,
  type GeneratedIdentity,
} from '../modules/openmls-native/src';

export type MlsIdentity = GeneratedIdentity;

export type KeyPackageUploadItem = {
  key_package: string;
  hash_ref: string;
  ciphersuite: string;
};

export type ClaimedKeyPackage = {
  user_id: number;
  key_package: string;
  hash_ref: string;
  ciphersuite: string;
};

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

export async function getOrCreateMlsIdentity(username: string): Promise<MlsIdentity> {
  const url = apiUrl();
  const account = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    `${url}\n${username.toLowerCase()}\nopenmls`
  );
  const storageKey = `stderr.mls.identity.${account}`;
  const options = { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY };

  const stored = await getItemAsync(storageKey, options);
  if (stored !== null) {
    return JSON.parse(stored) as MlsIdentity;
  }

  const created = await generateIdentity(username.toLowerCase());
  await setItemAsync(storageKey, JSON.stringify(created), options);
  return created;
}

async function fetchJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Cererea de chei a eșuat (${response.status}).`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getKeyPackageCount(accessToken: string): Promise<number> {
  const data = await fetchJson<{ available: number }>(
    `${apiUrl()}/keys/packages/count`,
    accessToken,
    { method: 'GET' }
  );
  return data.available;
}

export async function uploadKeyPackages(
  accessToken: string,
  packages: KeyPackageUploadItem[]
): Promise<{ uploaded: number; available: number }> {
  return fetchJson<{ uploaded: number; available: number }>(
    `${apiUrl()}/keys/packages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ packages }),
    }
  );
}

export async function getMlsState(username: string): Promise<string> {
  const url = apiUrl();
  const account = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    `${url}\n${username.toLowerCase()}\nopenmls`
  );
  const stored = await getItemAsync(`stderr.mls.state.${account}`, {
    keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return stored ?? '';
}

export async function saveMlsState(username: string, stateJson: string): Promise<void> {
  const url = apiUrl();
  const account = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    `${url}\n${username.toLowerCase()}\nopenmls`
  );
  await setItemAsync(`stderr.mls.state.${account}`, stateJson, {
    keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function ensureKeyPackages(
  accessToken: string,
  username: string,
  targetPoolSize = 10
): Promise<number> {
  const available = await getKeyPackageCount(accessToken);
  const missing = Math.max(0, targetPoolSize - available);
  if (missing === 0) {
    return available;
  }

  const identity = await getOrCreateMlsIdentity(username);
  let stateJson = await getMlsState(username);
  const packages: KeyPackageUploadItem[] = [];
  for (let i = 0; i < missing; i += 1) {
    const kp = await createKeyPackage(stateJson, identity.identity, identity.signer_json);
    stateJson = kp.state_json;
    packages.push({
      key_package: kp.key_package_b64,
      hash_ref: kp.hash_ref_b64,
      ciphersuite: kp.ciphersuite,
    });
  }

  await saveMlsState(username, stateJson);
  const res = await uploadKeyPackages(accessToken, packages);
  return res.available;
}

export async function claimUserKeyPackage(
  accessToken: string,
  userId: number
): Promise<ClaimedKeyPackage> {
  return fetchJson<ClaimedKeyPackage>(
    `${apiUrl()}/keys/packages/${userId}`,
    accessToken,
    { method: 'GET' }
  );
}

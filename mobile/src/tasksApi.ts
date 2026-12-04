import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';
import { getItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import nacl from 'tweetnacl';

export type PublicUser = {
  id: number;
  username: string;
  public_key: string;
  signing_key: string;
};

export type GroupInfo = {
  id: number;
  name: string;
  owner_id: number;
  member_ids: number[];
};

export type EncryptedTaskPayload = {
  title: string;
  description?: string;
  deadline: string;
  deadlineAt?: number;
  status: 'in_progress' | 'completed';
  position: number;
  completionNote?: string;
  history: Array<{
    actor: string;
    label: string;
    detail: string;
    date: string;
    current?: boolean;
  }>;
};

export type ServerTaskItem = {
  id: number;
  creator_id: number;
  ciphertext: string;
  nonce: string;
  wrapped_key: string;
  chain: Array<{
    from_user_id: number;
    from_group_id: number | null;
    to_user_id: number | null;
    to_group_id: number | null;
    signature: string;
  }>;
};

export type DecryptedTask = ServerTaskItem & {
  payload: EncryptedTaskPayload;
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

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const pairs = hex.match(/[\da-f]{2}/gi);
  if (!pairs || pairs.length * 2 !== hex.length) {
    throw new Error('Cheie hex invalidă.');
  }
  return Uint8Array.from(pairs, p => Number.parseInt(p, 16));
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

async function getDeviceKeys(username: string) {
  const url = apiUrl();
  const account = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    `${url}\n${username.toLowerCase()}`
  );
  const stored = await getItemAsync(`stderr.auth.keys.${account}`, {
    keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  const seedLength = nacl.box.secretKeyLength + nacl.sign.seedLength;
  if (!stored || stored.length !== seedLength * 2) {
    throw new Error('Cheile dispozitivului nu au fost găsite.');
  }
  const bytes = fromHex(stored);
  const encSecret = bytes.subarray(0, nacl.box.secretKeyLength);
  const signSeed = bytes.subarray(nacl.box.secretKeyLength);
  return {
    encKeyPair: nacl.box.keyPair.fromSecretKey(encSecret),
    signKeyPair: nacl.sign.keyPair.fromSeed(signSeed),
  };
}

async function authedJson<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${apiUrl()}${path}`, {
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
      throw new Error(`Cererea a eșuat (${response.status}).`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function wrapTaskKey(
  symKey: Uint8Array,
  recipientPubHex: string,
  senderSecretKey: Uint8Array,
  senderPubKey: Uint8Array
): Promise<string> {
  const nonce = await getRandomBytesAsync(nacl.box.nonceLength);
  const boxed = nacl.box(symKey, nonce, fromHex(recipientPubHex), senderSecretKey);
  return JSON.stringify({
    epk: toHex(senderPubKey),
    nonce: toHex(nonce),
    box: toHex(boxed),
  });
}

function unwrapTaskKey(wrappedJson: string, mySecretKey: Uint8Array): Uint8Array {
  const parsed = JSON.parse(wrappedJson) as { epk: string; nonce: string; box: string };
  const opened = nacl.box.open(
    fromHex(parsed.box),
    fromHex(parsed.nonce),
    fromHex(parsed.epk),
    mySecretKey
  );
  if (!opened) {
    throw new Error('Nu s-a putut decripta cheia task-ului.');
  }
  return opened;
}

export async function fetchMe(accessToken: string): Promise<{ id: number; username: string }> {
  return authedJson('/me', accessToken, { method: 'GET' });
}

export async function listUsers(accessToken: string): Promise<PublicUser[]> {
  return authedJson('/users', accessToken, { method: 'GET' });
}

export async function listGroups(accessToken: string): Promise<GroupInfo[]> {
  return authedJson('/groups', accessToken, { method: 'GET' });
}

export async function fetchTasks(
  accessToken: string,
  myUsername: string
): Promise<DecryptedTask[]> {
  const items = await authedJson<ServerTaskItem[]>('/tasks', accessToken, { method: 'GET' });
  const { encKeyPair } = await getDeviceKeys(myUsername);

  return items.map(item => {
    const symKey = unwrapTaskKey(item.wrapped_key, encKeyPair.secretKey);
    const plainBytes = nacl.secretbox.open(
      fromHex(item.ciphertext),
      fromHex(item.nonce),
      symKey
    );
    if (!plainBytes) {
      throw new Error(`Nu s-a putut decripta task-ul #${item.id}.`);
    }
    return {
      ...item,
      payload: JSON.parse(decodeUtf8(plainBytes)) as EncryptedTaskPayload,
    };
  });
}

export async function createEncryptedTask(
  accessToken: string,
  myUserId: number,
  myUsername: string,
  recipient: { to_user_id?: number; to_group_id?: number },
  recipientUsers: PublicUser[],
  payload: EncryptedTaskPayload
): Promise<number> {
  const { encKeyPair, signKeyPair } = await getDeviceKeys(myUsername);
  const symKey = await getRandomBytesAsync(nacl.secretbox.keyLength);
  const nonce = await getRandomBytesAsync(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(encodeUtf8(JSON.stringify(payload)), nonce, symKey);

  const wrapped_keys: Record<number, string> = {};
  wrapped_keys[myUserId] = await wrapTaskKey(
    symKey,
    toHex(encKeyPair.publicKey),
    encKeyPair.secretKey,
    encKeyPair.publicKey
  );
  for (const user of recipientUsers) {
    wrapped_keys[user.id] = await wrapTaskKey(
      symKey,
      user.public_key,
      encKeyPair.secretKey,
      encKeyPair.publicKey
    );
  }

  const sigPayload = encodeUtf8(
    JSON.stringify({
      from_user_id: myUserId,
      to_user_id: recipient.to_user_id ?? null,
      to_group_id: recipient.to_group_id ?? null,
      position: payload.position,
      ciphertext: toHex(ciphertext),
    })
  );
  const signature = toHex(nacl.sign.detached(sigPayload, signKeyPair.secretKey));

  const res = await authedJson<{ id: number }>('/tasks', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      ciphertext: toHex(ciphertext),
      nonce: toHex(nonce),
      to_user_id: recipient.to_user_id ?? null,
      to_group_id: recipient.to_group_id ?? null,
      signature,
      wrapped_keys,
    }),
  });
  return res.id;
}

export async function completeEncryptedTask(
  accessToken: string,
  myUsername: string,
  task: DecryptedTask,
  completionNote: string
): Promise<void> {
  const { encKeyPair } = await getDeviceKeys(myUsername);
  const symKey = unwrapTaskKey(task.wrapped_key, encKeyPair.secretKey);
  const nonce = await getRandomBytesAsync(nacl.secretbox.nonceLength);
  const updatedPayload: EncryptedTaskPayload = {
    ...task.payload,
    status: 'completed',
    completionNote: completionNote.trim(),
  };
  const ciphertext = nacl.secretbox(
    encodeUtf8(JSON.stringify(updatedPayload)),
    nonce,
    symKey
  );

  await authedJson(`/tasks/${task.id}/complete`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      ciphertext: toHex(ciphertext),
      nonce: toHex(nonce),
    }),
  });
}

export async function delegateEncryptedTask(
  accessToken: string,
  myUserId: number,
  myUsername: string,
  task: DecryptedTask,
  recipient: { to_user_id?: number; to_group_id?: number },
  recipientUsers: PublicUser[],
  updatedPayload: EncryptedTaskPayload
): Promise<void> {
  const { encKeyPair, signKeyPair } = await getDeviceKeys(myUsername);
  const symKey = unwrapTaskKey(task.wrapped_key, encKeyPair.secretKey);
  const nonce = await getRandomBytesAsync(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(
    encodeUtf8(JSON.stringify(updatedPayload)),
    nonce,
    symKey
  );

  const wrapped_keys: Record<number, string> = {};
  for (const user of recipientUsers) {
    wrapped_keys[user.id] = await wrapTaskKey(
      symKey,
      user.public_key,
      encKeyPair.secretKey,
      encKeyPair.publicKey
    );
  }

  const prevSig = task.chain[task.chain.length - 1]?.signature ?? '';
  const sigPayload = encodeUtf8(
    JSON.stringify({
      task_id: task.id,
      from_user_id: myUserId,
      to_user_id: recipient.to_user_id ?? null,
      to_group_id: recipient.to_group_id ?? null,
      position: updatedPayload.position,
      prev_sig: prevSig,
    })
  );
  const signature = toHex(nacl.sign.detached(sigPayload, signKeyPair.secretKey));

  await authedJson(`/tasks/${task.id}/delegate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      to_user_id: recipient.to_user_id ?? null,
      to_group_id: recipient.to_group_id ?? null,
      signature,
      wrapped_keys,
      ciphertext: toHex(ciphertext),
      nonce: toHex(nonce),
    }),
  });
}

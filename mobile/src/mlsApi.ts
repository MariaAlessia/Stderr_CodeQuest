import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import {
  addMember,
  commitUpdate,
  createGroup,
  decryptMessage,
  encryptMessage,
  processWelcome,
} from '../modules/openmls-native/src';
import { claimUserKeyPackage, getMlsState, getOrCreateMlsIdentity, saveMlsState } from './keysApi';

export type MlsMessageKind = 'welcome' | 'commit' | 'application';

export type MlsInboxMessage = {
  id: number;
  group_id: string;
  sender_id: number;
  kind: MlsMessageKind;
  epoch: number | null;
  payload: string;
};

type PeerChannelMap = Record<string, { group_id: string; epoch: number }>;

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

async function mlsFetch<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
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
      throw new Error(`Cererea MLS a eșuat (${response.status}).`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function peerChannelsKey(username: string) {
  const account = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    `${apiUrl()}\n${username.toLowerCase()}\nmls-peers`
  );
  return `stderr.mls.peers.${account}`;
}

async function loadPeerChannels(username: string): Promise<PeerChannelMap> {
  const raw = await getItemAsync(await peerChannelsKey(username), {
    keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return raw ? (JSON.parse(raw) as PeerChannelMap) : {};
}

async function savePeerChannels(username: string, map: PeerChannelMap): Promise<void> {
  await setItemAsync(await peerChannelsKey(username), JSON.stringify(map), {
    keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function sendMlsMessages(
  accessToken: string,
  groupId: string,
  kind: MlsMessageKind,
  epoch: number | null,
  deliveries: Array<{ recipient_id: number; payload: string }>
): Promise<{ sent: number; epoch: number | null }> {
  return mlsFetch('/mls/messages', accessToken, {
    method: 'POST',
    body: JSON.stringify({ group_id: groupId, kind, epoch, deliveries }),
  });
}

export async function listMlsMessages(
  accessToken: string,
  groupId?: string
): Promise<MlsInboxMessage[]> {
  const qs = groupId ? `?group_id=${encodeURIComponent(groupId)}` : '';
  const res = await mlsFetch<{ messages: MlsInboxMessage[] }>(
    `/mls/messages${qs}`,
    accessToken,
    { method: 'GET' }
  );
  return res.messages;
}

export async function ackMlsMessages(accessToken: string, messageIds: number[]): Promise<number> {
  if (messageIds.length === 0) {
    return 0;
  }
  const res = await mlsFetch<{ acked: number }>('/mls/messages/ack', accessToken, {
    method: 'POST',
    body: JSON.stringify({ message_ids: messageIds }),
  });
  return res.acked;
}

export async function ensurePeerChannel(
  accessToken: string,
  myUsername: string,
  peerUserId: number
): Promise<{ group_id: string; epoch: number }> {
  const peers = await loadPeerChannels(myUsername);
  const existing = peers[String(peerUserId)];
  if (existing) {
    return existing;
  }

  const identity = await getOrCreateMlsIdentity(myUsername);
  let stateJson = await getMlsState(myUsername);

  const peerKp = await claimUserKeyPackage(accessToken, peerUserId);
  const created = await createGroup(stateJson, identity.identity, identity.signer_json);
  stateJson = created.state_json;

  const added = await addMember(
    stateJson,
    created.group_id_b64,
    identity.signer_json,
    peerKp.key_package
  );
  stateJson = added.state_json;

  const sent = await sendMlsMessages(accessToken, created.group_id_b64, 'welcome', 1, [
    { recipient_id: peerUserId, payload: added.welcome_b64 },
  ]);

  await saveMlsState(myUsername, stateJson);
  const channel = { group_id: created.group_id_b64, epoch: sent.epoch ?? 1 };
  peers[String(peerUserId)] = channel;
  await savePeerChannels(myUsername, peers);
  return channel;
}

export async function encryptAndSendMls(
  accessToken: string,
  myUsername: string,
  peerUserId: number,
  plaintextBase64: string
): Promise<{ group_id: string; epoch: number }> {
  const channel = await ensurePeerChannel(accessToken, myUsername, peerUserId);
  const identity = await getOrCreateMlsIdentity(myUsername);
  const stateJson = await getMlsState(myUsername);

  const encrypted = await encryptMessage(
    stateJson,
    channel.group_id,
    identity.signer_json,
    plaintextBase64
  );
  await saveMlsState(myUsername, encrypted.state_json);

  await sendMlsMessages(accessToken, channel.group_id, 'application', channel.epoch, [
    { recipient_id: peerUserId, payload: encrypted.ciphertext_b64 },
  ]);
  return channel;
}

export async function rotatePeerEpoch(
  accessToken: string,
  myUsername: string,
  peerUserId: number
): Promise<number> {
  const peers = await loadPeerChannels(myUsername);
  const channel = peers[String(peerUserId)];
  if (!channel) {
    throw new Error('Canalul MLS cu destinatarul nu este inițializat.');
  }

  const identity = await getOrCreateMlsIdentity(myUsername);
  const stateJson = await getMlsState(myUsername);
  const updated = await commitUpdate(stateJson, channel.group_id, identity.signer_json);

  const res = await sendMlsMessages(accessToken, channel.group_id, 'commit', channel.epoch, [
    { recipient_id: peerUserId, payload: updated.commit_b64 },
  ]);

  await saveMlsState(myUsername, updated.state_json);
  channel.epoch = res.epoch ?? channel.epoch + 1;
  await savePeerChannels(myUsername, peers);
  return channel.epoch;
}

export async function syncMlsInbox(
  accessToken: string,
  myUsername: string
): Promise<Array<{ sender_id: number; group_id: string; plaintext_b64: string }>> {
  const messages = await listMlsMessages(accessToken);
  if (messages.length === 0) {
    return [];
  }

  let stateJson = await getMlsState(myUsername);
  const peers = await loadPeerChannels(myUsername);
  const ackIds: number[] = [];
  const decrypted: Array<{ sender_id: number; group_id: string; plaintext_b64: string }> = [];

  for (const msg of messages) {
    if (msg.kind === 'welcome') {
      const joined = await processWelcome(stateJson, msg.payload);
      stateJson = joined.state_json;
      peers[String(msg.sender_id)] = {
        group_id: joined.group_id_b64,
        epoch: msg.epoch ?? 1,
      };
      ackIds.push(msg.id);
    } else {
      const dec = await decryptMessage(stateJson, msg.group_id, msg.payload);
      stateJson = dec.state_json;
      if (dec.kind === 'commit' && msg.epoch !== null) {
        peers[String(msg.sender_id)] = {
          group_id: msg.group_id,
          epoch: msg.epoch + 1,
        };
      } else if (dec.kind === 'application' && dec.plaintext_b64) {
        decrypted.push({
          sender_id: msg.sender_id,
          group_id: msg.group_id,
          plaintext_b64: dec.plaintext_b64,
        });
      }
      ackIds.push(msg.id);
    }
  }

  await saveMlsState(myUsername, stateJson);
  await savePeerChannels(myUsername, peers);
  await ackMlsMessages(accessToken, ackIds);
  return decrypted;
}

import { requireNativeModule } from 'expo-modules-core';

export type GeneratedIdentity = {
  identity: string;
  public_key_b64: string;
  signer_json: string;
};

export type GeneratedKeyPackage = {
  state_json: string;
  key_package_b64: string;
  hash_ref_b64: string;
  ciphersuite: string;
};

export type GroupResult = {
  state_json: string;
  group_id_b64: string;
};

export type AddMemberResult = {
  state_json: string;
  commit_b64: string;
  welcome_b64: string;
};

export type EncryptResult = {
  state_json: string;
  ciphertext_b64: string;
};

export type DecryptResult = {
  state_json: string;
  kind: 'application' | 'commit' | 'proposal';
  plaintext_b64: string | null;
};

export type UpdateResult = {
  state_json: string;
  commit_b64: string;
};

type NativeModule = {
  generateIdentity(identity: string): Promise<string>;
  createKeyPackage(stateJson: string, identity: string, signerJson: string): Promise<string>;
  createGroup(stateJson: string, identity: string, signerJson: string): Promise<string>;
  addMember(
    stateJson: string,
    groupIdB64: string,
    signerJson: string,
    keyPackageB64: string
  ): Promise<string>;
  processWelcome(stateJson: string, welcomeB64: string): Promise<string>;
  encryptMessage(
    stateJson: string,
    groupIdB64: string,
    signerJson: string,
    plaintextB64: string
  ): Promise<string>;
  decryptMessage(stateJson: string, groupIdB64: string, messageB64: string): Promise<string>;
  commitUpdate(stateJson: string, groupIdB64: string, signerJson: string): Promise<string>;
};

function getNative(): NativeModule {
  return requireNativeModule<NativeModule>('OpenmlsNative');
}

function parseNativeJson<T>(raw: string): T {
  const parsed = JSON.parse(raw) as T & { error?: string };
  if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
    throw new Error(parsed.error);
  }
  return parsed;
}

export async function generateIdentity(identity: string): Promise<GeneratedIdentity> {
  return parseNativeJson<GeneratedIdentity>(await getNative().generateIdentity(identity));
}

export async function createKeyPackage(
  stateJson: string,
  identity: string,
  signerJson: string
): Promise<GeneratedKeyPackage> {
  return parseNativeJson<GeneratedKeyPackage>(
    await getNative().createKeyPackage(stateJson, identity, signerJson)
  );
}

export async function createGroup(
  stateJson: string,
  identity: string,
  signerJson: string
): Promise<GroupResult> {
  return parseNativeJson<GroupResult>(
    await getNative().createGroup(stateJson, identity, signerJson)
  );
}

export async function addMember(
  stateJson: string,
  groupIdB64: string,
  signerJson: string,
  keyPackageB64: string
): Promise<AddMemberResult> {
  return parseNativeJson<AddMemberResult>(
    await getNative().addMember(stateJson, groupIdB64, signerJson, keyPackageB64)
  );
}

export async function processWelcome(
  stateJson: string,
  welcomeB64: string
): Promise<GroupResult> {
  return parseNativeJson<GroupResult>(
    await getNative().processWelcome(stateJson, welcomeB64)
  );
}

export async function encryptMessage(
  stateJson: string,
  groupIdB64: string,
  signerJson: string,
  plaintextB64: string
): Promise<EncryptResult> {
  return parseNativeJson<EncryptResult>(
    await getNative().encryptMessage(stateJson, groupIdB64, signerJson, plaintextB64)
  );
}

export async function decryptMessage(
  stateJson: string,
  groupIdB64: string,
  messageB64: string
): Promise<DecryptResult> {
  return parseNativeJson<DecryptResult>(
    await getNative().decryptMessage(stateJson, groupIdB64, messageB64)
  );
}

export async function commitUpdate(
  stateJson: string,
  groupIdB64: string,
  signerJson: string
): Promise<UpdateResult> {
  return parseNativeJson<UpdateResult>(
    await getNative().commitUpdate(stateJson, groupIdB64, signerJson)
  );
}

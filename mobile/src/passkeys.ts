import {
  loginPasskeyBegin,
  loginPasskeyFinish,
  registerPasskeyBegin,
  registerPasskeyFinish,
  type PasskeyOptions,
} from './authApi';

export interface PasskeyAdapter {
  /** Return null when the user cancels the OS prompt. */
  get(options: PasskeyOptions): Promise<object | null>;
  create(options: PasskeyOptions): Promise<object | null>;
}

export function getPasskeyAdapter(): PasskeyAdapter | null {
  // Native builds can supply an adapter after the application/domain association is configured.
  // Expo Go leaves the native feature unavailable.
  return null;
}

export async function signInWithPasskey(adapter: PasskeyAdapter, username?: string) {
  const credential = await adapter.get(await loginPasskeyBegin(username));
  return credential === null ? null : await loginPasskeyFinish(credential);
}

export async function addPasskey(adapter: PasskeyAdapter, accessToken: string, name?: string) {
  const credential = await adapter.create(await registerPasskeyBegin(accessToken));
  return credential === null ? null : await registerPasskeyFinish(accessToken, credential, name);
}

import { NativeModules } from 'react-native';
import { Passkey, type PasskeyCreateRequest, type PasskeyGetRequest } from 'react-native-passkey';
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

async function runNativeRequest<T extends { id: string; rawId?: string; type?: string }>(
  request: () => Promise<T>,
) {
  try {
    const credential = await request();
    return {
      ...credential,
      rawId: credential.rawId ?? credential.id,
      type: credential.type ?? 'public-key',
    };
  } catch (reason) {
    const code = typeof reason === 'object' && reason !== null && 'error' in reason ? reason.error : undefined;
    switch (code) {
      case 'UserCancelled':
      case 'Aborted':
        return null;
      case 'BadConfiguration':
        throw new Error('Domeniul Passkey nu este asociat cu aceasta instalare a aplicatiei.');
      case 'NoCredentials':
        throw new Error('Nu am gasit o cheie de acces. Autentifica-te cu parola si adauga una din Securitate.');
      case 'CredentialAlreadyExists':
        throw new Error('Exista deja o cheie de acces pentru acest cont.');
      case 'NoCreateOption':
        throw new Error('Telefonul nu are un furnizor de chei de acces disponibil.');
      case 'TimedOut':
        throw new Error('Cererea Passkey a expirat. Incearca din nou.');
      default:
        throw new Error('Telefonul nu a putut finaliza operatiunea Passkey.');
    }
  }
}

export function getPasskeyAvailability(): { adapter: PasskeyAdapter | null; message: string } {
  if (!NativeModules.Passkey) {
    return { adapter: null, message: 'Passkey necesita un build nativ al aplicatiei. In Expo Go poti folosi parola si codul 2FA.' };
  }
  if (!Passkey.isSupported()) {
    return { adapter: null, message: 'Sistemul acestui telefon nu suporta Passkey.' };
  }
  const rpId = process.env.EXPO_PUBLIC_WEBAUTHN_RP_ID?.trim().toLowerCase();
  if (!rpId) {
    return { adapter: null, message: 'Domeniul Passkey nu este configurat pentru aceasta aplicatie.' };
  }

  function verifyDomain(domain: unknown) {
    if (domain !== rpId) throw new Error('Domeniul Passkey al serverului difera de cel configurat in aplicatie.');
  }

  const adapter: PasskeyAdapter = {
    create(options) {
      const request = options as unknown as PasskeyCreateRequest;
      verifyDomain(request.rp?.id);
      if (!request.user?.id || !Array.isArray(request.pubKeyCredParams) || request.pubKeyCredParams.length === 0) {
        throw new Error('Serverul a trimis optiuni de inregistrare Passkey invalide.');
      }
      return runNativeRequest(() => Passkey.create(request));
    },
    get(options) {
      const request = options as unknown as PasskeyGetRequest;
      verifyDomain(request.rpId);
      return runNativeRequest(() => Passkey.get(request));
    },
  };
  return { adapter, message: '' };
}

export async function signInWithPasskey(adapter: PasskeyAdapter, username?: string) {
  const credential = await adapter.get(await loginPasskeyBegin(username));
  return credential === null ? null : await loginPasskeyFinish(credential);
}

export async function addPasskey(adapter: PasskeyAdapter, accessToken: string, name?: string) {
  const credential = await adapter.create(await registerPasskeyBegin(accessToken));
  return credential === null ? null : await registerPasskeyFinish(accessToken, credential, name);
}

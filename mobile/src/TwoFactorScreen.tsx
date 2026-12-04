import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import Svg, { Path } from 'react-native-svg';
import { toQR } from 'toqr';
import { AuthStep, AuthError, authStepStyles as styles } from './AuthStep';
import { AuthButton, authColors } from './AuthUI';
import { AuthApiError, confirmTotp, recoverTotpLogin, setupTotp, type TotpConfirmation, type TotpSetup, verifyTotpLogin } from './authApi';

export type PendingAuth = { kind: 'setup' | 'verify'; token: string };

type Navigation = {
  onCancel: () => void;
  onAuthenticated: (accessToken: string) => void;
};

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : 'A aparut o eroare. Incearca din nou.';
}

function CodeInput({ code, onChange, onSubmit, disabled }: {
  code: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Cod de 6 cifre</Text>
      <TextInput
        accessibilityLabel="Cod de 6 cifre"
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={6}
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        value={code}
        onChangeText={value => onChange(value.replace(/[^0-9]/g, ''))}
        onSubmitEditing={onSubmit}
        style={styles.input}
      />
    </View>
  );
}

function SetupQr({ uri }: { uri: string }) {
  // Keep the QR generation on the device. The provisioning URI contains the TOTP secret.
  const bits = toQR(uri);
  const size = Math.sqrt(bits.length);
  const path = Array.from(bits, (cell, index) =>
    cell ? `M${index % size + 4} ${Math.floor(index / size) + 4}h1v1h-1z` : '',
  ).join('');

  return (
    <View style={local.qr} accessible accessibilityLabel="Cod QR pentru aplicatia de autentificare">
      <Svg width="100%" height="100%" viewBox={`0 0 ${size + 8} ${size + 8}`}>
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

async function copyText(value: string) {
  if (!await setStringAsync(value)) throw new Error('Copierea nu a reusit. Incearca din nou.');
}

function SetupScreen({ token, onCancel, onAuthenticated }: Navigation & { token: string }) {
  const request = useRef<Promise<TotpSetup> | null>(null);
  const submitting = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [confirmation, setConfirmation] = useState<TotpConfirmation | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(true);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let active = true;
    request.current ??= setupTotp(token);
    void request.current.then(
      result => { if (active) setSetup(result); },
      reason => {
        if (!active) return;
        setExpired(reason instanceof AuthApiError && reason.expired);
        setError(errorMessage(reason));
      },
    ).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token, attempt]);

  async function submit() {
    if (!setup || !/^\d{6}$/.test(code) || expired || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const result = await confirmTotp(token, code);
      request.current = null;
      setSetup(null);
      setCode('');
      setConfirmation(result);
    } catch (reason) {
      setExpired(reason instanceof AuthApiError && reason.expired);
      setError(errorMessage(reason));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function copy(value: string, message: string) {
    setFeedback('');
    setError('');
    try {
      await copyText(value);
      setFeedback(message);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  if (confirmation) {
    const { recovery_codes, access_token } = confirmation;
    return (
      <AuthStep
        title="Coduri de recuperare"
        description="Salveaza cele 10 coduri intr-un loc sigur. Ti se afiseaza o singura data."
      >
        <View style={local.codes}>
          {recovery_codes.map((value, index) => (
            <Text key={index} selectable style={styles.preformatted}>{index + 1}. {value}</Text>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          style={styles.secondary}
          onPress={() => void copy(recovery_codes.join('\n'), 'Codurile au fost copiate.')}
        >
          <Text style={styles.secondaryText}>Copiaza toate codurile</Text>
        </Pressable>
        {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
        <AuthError message={error} />
        <AuthButton label="Am salvat codurile" onPress={() => onAuthenticated(access_token)} />
      </AuthStep>
    );
  }

  return (
    <AuthStep
      title="Configureaza autentificarea 2FA"
      description="Scaneaza codul QR sau introdu cheia manual in aplicatia de autentificare."
      onBack={busy ? undefined : onCancel}
    >
      {setup && !expired && (
        <>
          <SetupQr uri={setup.otpauth_uri} />
          <View style={styles.field}>
            <Text style={styles.label}>Cheie de configurare</Text>
            <Text selectable style={styles.preformatted}>{setup.secret}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            style={styles.secondary}
            onPress={() => void copy(setup.secret, 'Cheia a fost copiata.')}
          >
            <Text style={styles.secondaryText}>Copiaza cheia</Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            style={styles.link}
            onPress={() => {
              void Linking.openURL(setup.otpauth_uri).catch(() => {
                setError('Deschide manual aplicatia de autentificare si foloseste codul QR sau cheia.');
              });
            }}
          >
            <Text style={styles.linkText}>Deschide aplicatia de autentificare</Text>
          </Pressable>
          <CodeInput code={code} onChange={setCode} onSubmit={submit} disabled={busy} />
        </>
      )}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
      <AuthError message={error} />
      {expired ? (
        <AuthButton label="Reia autentificarea" onPress={onCancel} />
      ) : setup ? (
        <AuthButton label={busy ? 'Se verifica…' : 'Activeaza 2FA'} onPress={!busy && code.length === 6 ? submit : undefined} />
      ) : busy ? (
        <Text accessibilityLiveRegion="polite" style={styles.label}>Se pregateste configurarea…</Text>
      ) : (
        <AuthButton label="Incearca din nou" onPress={() => {
          request.current = null;
          setError('');
          setBusy(true);
          setAttempt(previous => previous + 1);
        }} />
      )}
    </AuthStep>
  );
}

function VerifyScreen({ token, onCancel, onAuthenticated, onSetup }: Navigation & {
  token: string;
  onSetup: (setupToken: string) => void;
}) {
  const [recovery, setRecovery] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [totpLocked, setTotpLocked] = useState(false);
  const [recoveryLocked, setRecoveryLocked] = useState(false);
  const [expired, setExpired] = useState(false);
  const requestInProgress = useRef(false);
  const normalized = value.trim().toLowerCase();
  const valid = recovery ? /^[a-z]+(?:-[a-z]+){3}$/.test(normalized) : /^\d{6}$/.test(normalized);
  const locked = recovery ? recoveryLocked : totpLocked;

  function switchMode(next: boolean) {
    if (requestInProgress.current) return;
    setRecovery(next);
    setValue('');
    setError('');
  }

  async function submit() {
    if (!valid || locked || expired || requestInProgress.current) return;
    requestInProgress.current = true;
    setBusy(true);
    setError('');
    try {
      if (recovery) {
        const response = await recoverTotpLogin(token, normalized);
        if (!response.access_token) throw new Error('Configurarea 2FA trebuie reluata.');
        onSetup(response.access_token);
      } else {
        const response = await verifyTotpLogin(token, normalized);
        if (!response.access_token) throw new Error('Verificarea 2FA nu a acordat acces.');
        onAuthenticated(response.access_token);
      }
    } catch (reason) {
      if (reason instanceof AuthApiError) {
        if (reason.expired) setExpired(true);
        if (reason.status === 429) {
          if (recovery) {
            setRecoveryLocked(true);
          } else {
            setTotpLocked(true);
            setRecovery(true);
            setValue('');
          }
        }
      }
      setError(errorMessage(reason));
    } finally {
      requestInProgress.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthStep
      title={recovery ? 'Cod de recuperare' : 'Verificare 2FA'}
      description={recovery
        ? 'Introdu unul dintre codurile de recuperare salvate. Dupa verificare vei configura din nou 2FA.'
        : 'Introdu codul de 6 cifre din aplicatia de autentificare.'}
      onBack={busy ? undefined : onCancel}
    >
      {!expired && !locked && (
        recovery ? (
          <View style={styles.field}>
            <Text style={styles.label}>Cod de recuperare</Text>
            <TextInput
              accessibilityLabel="Cod de recuperare"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              maxLength={128}
              placeholder="cuvant-cuvant-cuvant-cuvant"
              placeholderTextColor={authColors.muted}
              value={value}
              onChangeText={setValue}
              onSubmitEditing={submit}
              style={styles.input}
            />
          </View>
        ) : <CodeInput code={value} onChange={setValue} onSubmit={submit} disabled={busy} />
      )}
      <AuthError message={error} />
      {expired ? (
        <AuthButton label="Reia autentificarea" onPress={onCancel} />
      ) : (
        <>
          {!locked && <AuthButton label={busy ? 'Se verifica…' : 'Verifica'} onPress={valid && !busy ? submit : undefined} />}
          {((recovery && !totpLocked) || (!recovery && !recoveryLocked)) && (
            <Pressable accessibilityRole="link" disabled={busy} style={styles.link} onPress={() => switchMode(!recovery)}>
              <Text style={styles.linkText}>
                {recovery ? 'Foloseste codul din aplicatie' : 'Foloseste un cod de recuperare'}
              </Text>
            </Pressable>
          )}
        </>
      )}
    </AuthStep>
  );
}

export function TwoFactorScreen({ pending, onSetup, ...navigation }: Navigation & {
  pending: PendingAuth;
  onSetup: (setupToken: string) => void;
}) {
  return pending.kind === 'setup'
    ? <SetupScreen token={pending.token} {...navigation} />
    : <VerifyScreen token={pending.token} onSetup={onSetup} {...navigation} />;
}

const local = StyleSheet.create({
  qr: { width: 184, height: 184, alignSelf: 'center', backgroundColor: '#FFFFFF' },
  codes: { gap: 6 },
});

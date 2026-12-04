import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { authStepStyles } from './AuthStep';
import { login, register, type TokenResponse } from './authApi';
import { AuthButton, authColors, AuthPrompt, authStyles, SieEmblem } from './AuthUI';
import { corners } from './corners';
import { getPasskeyAdapter, signInWithPasskey } from './passkeys';

export type AuthMode = 'login' | 'register';

const iconPaths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2z',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  eyeOff: 'M3 3l18 18 M10 6.2a10 10 0 0 1 2-.2c6.5 0 10 6 10 6a17 17 0 0 1-3 3.3 M6.1 8.1A16 16 0 0 0 2 12s3.5 6 10 6a11 11 0 0 0 4.4-.9',
};

function AuthIcon({ name }: { name: keyof typeof iconPaths }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={iconPaths[name]}
        fill="none"
        stroke={name === 'back' ? authColors.navy : authColors.muted}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function AuthScreen({ mode, registeredUsername, onBack, onOpen, onRegistered, onLogin }: {
  mode: AuthMode;
  registeredUsername: string | null;
  onBack: () => void;
  onOpen: (mode: AuthMode) => void;
  onRegistered: (username: string) => void;
  onLogin: (response: TokenResponse) => void;
}) {
  const isRegister = mode === 'register';
  const passkeyAdapter = getPasskeyAdapter();
  const title = isRegister ? 'Creeaza cont' : 'Autentificare';
  const [username, setUsername] = useState(registeredUsername ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const requestInProgress = useRef(false);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!requestInProgress.current) {
        onBack();
      }
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  async function submit() {
    if (requestInProgress.current) {
      return;
    }
    const enteredUsername = username.trim();
    const usernameLength = [...enteredUsername].length;
    const passwordLength = [...password].length;

    if (usernameLength < 3 || usernameLength > 32) {
      setError('Numele de utilizator trebuie sa aiba intre 3 si 32 de caractere.');
      return;
    }
    if (!passwordLength || passwordLength > 128 || (isRegister && passwordLength < 12)) {
      setError(isRegister
        ? 'Parola trebuie sa aiba intre 12 si 128 de caractere.'
        : 'Introdu o parola de cel mult 128 de caractere.');
      return;
    }

    requestInProgress.current = true;
    setSubmitting(true);
    setError('');
    Keyboard.dismiss();
    try {
      const credentials = { username: enteredUsername, password };
      if (isRegister) {
        onRegistered(await register(credentials));
      } else {
        onLogin(await login(credentials));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'A aparut o eroare. Incearca din nou.');
    } finally {
      requestInProgress.current = false;
      setSubmitting(false);
    }
  }

  async function submitPasskey() {
    if (!passkeyAdapter || requestInProgress.current) return;
    requestInProgress.current = true;
    setSubmitting(true);
    setError('');
    Keyboard.dismiss();
    try {
      const response = await signInWithPasskey(passkeyAdapter, username.trim() || undefined);
      if (response) onLogin(response);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Autentificarea cu Passkey a esuat.');
    } finally {
      requestInProgress.current = false;
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.page}>
            <Pressable
              accessibilityLabel="Inapoi"
              accessibilityRole="button"
              disabled={submitting}
              hitSlop={6}
              onPress={onBack}
              style={styles.backButton}
            >
              <AuthIcon name="back" />
            </Pressable>

            <View style={styles.main}>
              <View style={styles.intro}>
                <View style={styles.emblem}>
                  <SieEmblem />
                </View>
                <View style={styles.heading}>
                  <Text accessibilityRole="header" style={authStyles.title}>
                    {title}
                  </Text>
                  <Text style={authStyles.subtitle}>
                    {isRegister
                      ? 'Configureaza accesul in spatiul de lucru.'
                      : 'Introdu datele contului tau de echipa.'}
                  </Text>
                </View>
              </View>

              <View style={styles.form}>
                {registeredUsername && !error && (
                  <Text accessibilityLiveRegion="polite" style={styles.success}>
                    Contul a fost creat. Te poti autentifica acum.
                  </Text>
                )}
                <View style={styles.field}>
                  <Text style={styles.label}>Nume de utilizator</Text>
                  <View style={styles.inputRow}>
                    <AuthIcon name="user" />
                    <TextInput
                      accessibilityLabel="Nume de utilizator"
                      autoCapitalize="none"
                      autoComplete="username"
                      autoCorrect={false}
                      editable={!submitting}
                      onChangeText={setUsername}
                      onSubmitEditing={() => passwordInput.current?.focus()}
                      placeholder="Ex. andrei.popescu"
                      placeholderTextColor={authColors.muted}
                      returnKeyType="next"
                      style={styles.input}
                      submitBehavior="submit"
                      value={username}
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Parola</Text>
                    {!isRegister && (
                      <Pressable accessibilityRole="button" disabled>
                        <Text style={styles.forgotPassword}>Ai uitat parola?</Text>
                      </Pressable>
                    )}
                  </View>
                  <View style={styles.inputRow}>
                    <AuthIcon name="lock" />
                    <TextInput
                      ref={passwordInput}
                      accessibilityLabel="Parola"
                      autoCapitalize="none"
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      autoCorrect={false}
                      editable={!submitting}
                      onChangeText={setPassword}
                      onSubmitEditing={submit}
                      placeholder={isRegister ? 'Minim 12 caractere' : 'Introdu parola'}
                      placeholderTextColor={authColors.muted}
                      returnKeyType="go"
                      secureTextEntry={!passwordVisible}
                      style={styles.input}
                      value={password}
                    />
                    <Pressable
                      accessibilityLabel={passwordVisible ? 'Ascunde parola' : 'Afiseaza parola'}
                      accessibilityRole="button"
                      hitSlop={4}
                      onPress={() => setPasswordVisible(visible => !visible)}
                      style={styles.visibilityButton}
                    >
                      <AuthIcon name={passwordVisible ? 'eyeOff' : 'eye'} />
                    </Pressable>
                  </View>
                </View>

                {!!error && (
                  <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
                    {error}
                  </Text>
                )}
                <View style={styles.submit}>
                  <AuthButton label={submitting ? 'Se trimite…' : title} onPress={submitting ? undefined : submit} />
                </View>
                {!isRegister && (
                  <View style={authStepStyles.field}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={!passkeyAdapter || submitting}
                      onPress={submitPasskey}
                      style={[authStepStyles.secondary, (!passkeyAdapter || submitting) && authStepStyles.disabled]}
                    >
                      <Text style={authStepStyles.secondaryText}>Autentificare cu Passkey</Text>
                    </Pressable>
                    {!passkeyAdapter && (
                      <Text style={authStyles.subtitle}>
                        Passkey este disponibil intr-o versiune de dezvoltare compatibila.
                      </Text>
                    )}
                  </View>
                )}
              </View>

              <AuthPrompt
                disabled={submitting}
                prompt={isRegister ? 'Ai deja cont?' : 'Nu ai cont?'}
                label={isRegister ? 'Autentificare' : 'Creeaza cont'}
                onPress={() => onOpen(isRegister ? 'login' : 'register')}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  keyboard: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    padding: 24,
  },
  page: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 342,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    ...corners.control,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  main: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 31.5,
  },
  intro: {
    gap: 16,
  },
  emblem: {
    alignItems: 'center',
  },
  heading: {
    gap: 4,
  },
  form: {
    gap: 16,
  },
  field: {
    gap: 4,
  },
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    color: authColors.navy,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  forgotPassword: {
    color: authColors.navy,
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    includeFontPadding: false,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingLeft: 15,
    paddingRight: 7,
    borderWidth: 1,
    ...corners.control,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  input: {
    flex: 1,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 0,
    color: authColors.navy,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    includeFontPadding: false,
  },
  visibilityButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submit: {
    paddingTop: 8,
  },
  success: {
    color: '#236142',
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    lineHeight: 20,
  },
  error: {
    color: '#A61B29',
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    lineHeight: 20,
  },
});

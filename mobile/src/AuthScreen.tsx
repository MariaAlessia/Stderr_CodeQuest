import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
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
import { AuthButton, authColors, AuthPrompt, authStyles, SieEmblem } from './AuthUI';

export type AuthMode = 'login' | 'register';

const iconPaths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  email: 'M3 5h18v14H3z M3 6l9 7 9-7',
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

export function AuthScreen({ mode, onBack, onOpen }: {
  mode: AuthMode;
  onBack: () => void;
  onOpen: (mode: AuthMode) => void;
}) {
  const isRegister = mode === 'register';
  const title = isRegister ? 'Creează cont' : 'Autentificare';
  const [passwordVisible, setPasswordVisible] = useState(false);
  const emailInput = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.page}>
            <Pressable
              accessibilityLabel="Înapoi"
              accessibilityRole="button"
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
                      ? 'Configurează accesul în spațiul de lucru.'
                      : 'Introdu datele contului tău de echipă.'}
                  </Text>
                </View>
              </View>

              <View style={styles.form}>
                {isRegister && (
                  <View style={styles.field}>
                    <Text style={styles.label}>Nume complet</Text>
                    <View style={styles.inputRow}>
                      <TextInput
                        accessibilityLabel="Nume complet"
                        autoCapitalize="words"
                        autoComplete="name"
                        onSubmitEditing={() => emailInput.current?.focus()}
                        placeholder="Ex. Andrei Popescu"
                        placeholderTextColor={authColors.muted}
                        returnKeyType="next"
                        style={styles.input}
                        submitBehavior="submit"
                      />
                    </View>
                  </View>
                )}
                <View style={styles.field}>
                  <Text style={styles.label}>Adresă de email</Text>
                  <View style={styles.inputRow}>
                    <AuthIcon name="email" />
                    <TextInput
                      ref={emailInput}
                      accessibilityLabel="Adresă de email"
                      autoCapitalize="none"
                      autoComplete="email"
                      autoCorrect={false}
                      keyboardType="email-address"
                      onSubmitEditing={() => passwordInput.current?.focus()}
                      placeholder="nume@echipa.ro"
                      placeholderTextColor={authColors.muted}
                      returnKeyType="next"
                      style={styles.input}
                      submitBehavior="submit"
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Parolă</Text>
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
                      accessibilityLabel="Parolă"
                      autoCapitalize="none"
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      autoCorrect={false}
                      placeholder={isRegister ? 'Minim 8 caractere' : 'Introdu parola'}
                      placeholderTextColor={authColors.muted}
                      returnKeyType="done"
                      secureTextEntry={!passwordVisible}
                      style={styles.input}
                    />
                    <Pressable
                      accessibilityLabel={passwordVisible ? 'Ascunde parola' : 'Afișează parola'}
                      accessibilityRole="button"
                      hitSlop={4}
                      onPress={() => setPasswordVisible(visible => !visible)}
                      style={styles.visibilityButton}
                    >
                      <AuthIcon name={passwordVisible ? 'eyeOff' : 'eye'} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.submit}>
                  <AuthButton label={title} />
                </View>
              </View>

              <AuthPrompt
                prompt={isRegister ? 'Ai deja cont?' : 'Nu ai cont?'}
                label={isRegister ? 'Autentificare' : 'Creează cont'}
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
    borderRadius: 14,
    borderCurve: 'continuous',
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
    borderRadius: 16,
    borderCurve: 'continuous',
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
});

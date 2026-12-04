import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { type AuthMode, AuthScreen } from './AuthScreen';
import type { TokenResponse } from './authApi';
import { AuthButton, AuthPrompt, authStyles, SieEmblem } from './AuthUI';
import { PasskeySettings } from './PasskeySettings';
import { TasksScreen } from './TasksScreen';
import { type PendingAuth, TwoFactorScreen } from './TwoFactorScreen';

export default function App() {
  const [authHistory, setAuthHistory] = useState<AuthMode[]>([]);
  const [registeredUsername, setRegisteredUsername] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [pendingAuth, setPendingAuth] = useState<PendingAuth | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const authMode = authHistory[authHistory.length - 1];
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const goBack = useCallback(() => {
    setRegisteredUsername(null);
    setAuthHistory(history => history.slice(0, -1));
  }, []);

  const closeTasks = useCallback(() => {
    setSecurityOpen(false);
    setAccessToken(null);
  }, []);

  const cancelTwoFactor = useCallback(() => {
    setPendingAuth(null);
    setRegisteredUsername(null);
    setAuthHistory(['login']);
  }, []);

  function openAuth(mode: AuthMode) {
    setRegisteredUsername(null);
    setAuthHistory(history => {
      const previousIndex = history.indexOf(mode);
      return previousIndex === -1 ? [...history, mode] : history.slice(0, previousIndex + 1);
    });
  }

  function onRegistered(username: string) {
    setRegisteredUsername(username);
    setAuthHistory(['login']);
  }

  function onAuthenticated(token: string) {
    setPendingAuth(null);
    setAccessToken(token);
    setRegisteredUsername(null);
    setAuthHistory([]);
  }

  function onLogin(response: TokenResponse) {
    if (response.requires_2fa_setup && response.access_token) {
      setPendingAuth({ kind: 'setup', token: response.access_token });
    } else if (response.requires_2fa && response.challenge_token) {
      setPendingAuth({ kind: 'verify', token: response.challenge_token });
    } else if (!response.requires_2fa_setup && !response.requires_2fa && response.access_token) {
      onAuthenticated(response.access_token);
    } else {
      throw new Error('Serverul nu a confirmat pasul de autentificare.');
    }
  }

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {accessToken ? (
        <>
          <TasksScreen accessToken={accessToken} onExit={closeTasks} onOpenSecurity={() => setSecurityOpen(true)} />
          {securityOpen && <PasskeySettings accessToken={accessToken} onClose={() => setSecurityOpen(false)} />}
        </>
      ) : pendingAuth ? (
        <TwoFactorScreen
          pending={pendingAuth}
          onCancel={cancelTwoFactor}
          onSetup={token => setPendingAuth({ kind: 'setup', token })}
          onAuthenticated={onAuthenticated}
        />
      ) : authMode ? (
        <AuthScreen
          key={authMode}
          mode={authMode}
          registeredUsername={registeredUsername}
          onBack={goBack}
          onOpen={openAuth}
          onRegistered={onRegistered}
          onLogin={onLogin}
        />
      ) : (
        <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
          <View style={styles.main}>
            <SieEmblem />

            <View style={styles.intro}>
              <Text accessibilityRole="header" style={[authStyles.title, styles.centerText]}>
                Bine ai venit
              </Text>
              <Text style={[authStyles.subtitle, styles.centerText]}>
                Intra in spatiul de lucru al echipei tale.
              </Text>
            </View>

            <View style={styles.actions}>
              <AuthButton label="Autentificare" onPress={() => openAuth('login')} />
              <AuthPrompt
                prompt="Nu ai cont?"
                label="Creeaza cont"
                onPress={() => openAuth('register')}
              />
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  main: {
    width: '100%',
    maxWidth: 342,
    alignItems: 'center',
    gap: 32,
  },
  intro: {
    alignItems: 'center',
    gap: 8,
  },
  centerText: {
    textAlign: 'center',
  },
  actions: {
    alignSelf: 'stretch',
    paddingTop: 8,
    gap: 15.5,
  },
});

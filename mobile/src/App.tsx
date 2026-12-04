import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { type AuthMode, AuthScreen } from './AuthScreen';
import { AuthButton, authColors, AuthPrompt, authStyles, SieEmblem } from './AuthUI';
import { TasksScreen } from './TasksScreen';

export default function App() {
  const [authHistory, setAuthHistory] = useState<AuthMode[]>([]);
  const [showTasks, setShowTasks] = useState(false);
  const authMode = authHistory[authHistory.length - 1];
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const goBack = useCallback(() => {
    setAuthHistory(history => history.slice(0, -1));
  }, []);

  const closeTasks = useCallback(() => setShowTasks(false), []);

  function openAuth(mode: AuthMode) {
    setAuthHistory(history => {
      const previousIndex = history.indexOf(mode);
      return previousIndex === -1 ? [...history, mode] : history.slice(0, previousIndex + 1);
    });
  }

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {showTasks ? (
        <TasksScreen onExit={closeTasks} />
      ) : authMode ? (
        <AuthScreen key={authMode} mode={authMode} onBack={goBack} onOpen={openAuth} />
      ) : (
        <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
          <View style={styles.main}>
            <SieEmblem />

            <View style={styles.intro}>
              <Text accessibilityRole="header" style={[authStyles.title, styles.centerText]}>
                Bine ai venit
              </Text>
              <Text style={[authStyles.subtitle, styles.centerText]}>
                Intră în spațiul de lucru al echipei tale.
              </Text>
            </View>

            <View style={styles.actions}>
              <AuthButton label="Autentificare" onPress={() => openAuth('login')} />
              <AuthPrompt
                prompt="Nu ai cont?"
                label="Creează cont"
                onPress={() => openAuth('register')}
              />
              <Pressable accessibilityRole="link" onPress={() => setShowTasks(true)} style={styles.demoLink}>
                <Text style={styles.demoLabel}>Vezi task-urile demo</Text>
              </Pressable>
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
  demoLink: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  demoLabel: {
    color: authColors.navy,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    textAlign: 'center',
  },
});

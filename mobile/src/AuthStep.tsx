import { type ReactNode, useEffect } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { authColors, authStyles, SieEmblem } from './AuthUI';
import { corners } from './corners';
import { WorkspaceIcon } from './WorkspaceUI';

export function AuthStep({ title, description, onBack, children }: {
  title: string;
  description: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack?.();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  return (
    <SafeAreaView style={authStepStyles.screen}>
      <KeyboardAvoidingView style={authStepStyles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={authStepStyles.content} keyboardShouldPersistTaps="handled">
          <View style={authStepStyles.page}>
            {onBack && (
              <Pressable accessibilityRole="button" accessibilityLabel="Inapoi" onPress={onBack} style={authStepStyles.back}>
                <WorkspaceIcon name="back" color={authColors.navy} />
              </Pressable>
            )}
            <View style={authStepStyles.main}>
              <View style={authStepStyles.emblem}><SieEmblem /></View>
              <Text accessibilityRole="header" style={authStyles.title}>{title}</Text>
              <Text style={authStyles.subtitle}>{description}</Text>
              {children}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthError({ message }: { message: string }) {
  return message ? (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={authStepStyles.error}>
      {message}
    </Text>
  ) : null;
}

export const authStepStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  keyboard: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', padding: 24 },
  page: { width: '100%', maxWidth: 342, flexGrow: 1 },
  main: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24, gap: 12 },
  emblem: { alignItems: 'center', marginBottom: 4 },
  back: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    ...corners.control,
    borderWidth: 1,
    borderColor: '#DCE3EB',
    overflow: 'hidden',
  },
  label: { color: authColors.navy, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...corners.control,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    color: authColors.navy,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
  },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...corners.control,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  secondaryText: { color: authColors.navy, fontFamily: 'Inter_600SemiBold', fontSize: 14, textAlign: 'center' },
  link: { alignSelf: 'flex-start', paddingVertical: 8 },
  linkText: { color: authColors.navy, fontFamily: 'Inter_600SemiBold', fontSize: 14, textDecorationLine: 'underline' },
  error: { color: '#A61B29', fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  feedback: { color: '#236142', fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  field: { gap: 4 },
  preformatted: {
    padding: 12,
    backgroundColor: '#F5F7FA',
    ...corners.icon,
    color: authColors.navy,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 20,
  },
  disabled: { opacity: 0.55 },
});

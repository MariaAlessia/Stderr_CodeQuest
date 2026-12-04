import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { corners } from './corners';
import { colors } from './theme';

export const authColors = { navy: colors.navy, muted: colors.muted };

const emblemSize = 96;
// The blue disc is 1080 pixels wide and centered at (650, 568) in the source image.
const emblemScale = emblemSize / 1080;

export function SieEmblem() {
  return (
    <View style={styles.emblem}>
      <Image
        source={require('../assets/sie-emblem.png')}
        style={styles.emblemImage}
        resizeMode="stretch"
        accessible
        accessibilityLabel="Emblema Serviciului de Informatii Externe"
      />
    </View>
  );
}

export function AuthButton({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={!onPress} onPress={onPress} style={styles.button}>
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

export function AuthPrompt({ prompt, label, onPress, disabled }: {
  prompt: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.promptRow}>
      <Text style={styles.prompt}>{prompt}</Text>
      <Pressable accessibilityRole="link" disabled={disabled} hitSlop={8} onPress={onPress}>
        <Text style={styles.promptLink}>{label}</Text>
      </Pressable>
    </View>
  );
}

export const authStyles = StyleSheet.create({
  title: {
    color: authColors.navy,
    fontFamily: 'Inter_700Bold',
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
    includeFontPadding: false,
  },
  subtitle: {
    color: authColors.muted,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    includeFontPadding: false,
  },
});

const styles = StyleSheet.create({
  emblem: {
    width: emblemSize,
    height: emblemSize,
    borderRadius: emblemSize / 2,
    overflow: 'hidden',
  },
  emblemImage: {
    position: 'absolute',
    width: 1280 * emblemScale,
    height: 1158 * emblemScale,
    left: emblemSize / 2 - 650 * emblemScale,
    top: emblemSize / 2 - 568 * emblemScale,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    paddingVertical: 17,
    paddingHorizontal: 24,
    backgroundColor: authColors.navy,
    ...corners.control,
  },
  buttonLabel: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 20,
    textAlign: 'center',
    includeFontPadding: false,
  },
  promptRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  prompt: {
    color: authColors.muted,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
  },
  promptLink: {
    color: authColors.navy,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
});

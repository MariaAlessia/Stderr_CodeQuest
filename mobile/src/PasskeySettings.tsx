import { useRef, useState } from 'react';
import { Modal, Text, TextInput, View } from 'react-native';
import { AuthError, AuthStep, authStepStyles as styles } from './AuthStep';
import { AuthButton, authColors } from './AuthUI';
import { addPasskey, getPasskeyAvailability } from './passkeys';

export function PasskeySettings({ accessToken, onClose }: {
  accessToken: string;
  onClose: () => void;
}) {
  const { adapter, message } = getPasskeyAvailability();
  const requestInProgress = useRef(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function close() {
    if (!requestInProgress.current) onClose();
  }

  async function submit() {
    if (!adapter || requestInProgress.current) return;
    requestInProgress.current = true;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const result = await addPasskey(adapter, accessToken, name.trim() || undefined);
      if (result) {
        setName('');
        setSaved(true);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Cheia de acces nu a putut fi adaugata.');
    } finally {
      requestInProgress.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <AuthStep
        title="Securitate"
        description={adapter ? 'Adauga o cheie de acces pentru autentificare cu Passkey.' : message}
        onBack={busy ? undefined : close}
      >
        {adapter && (
          <View style={styles.field}>
            <Text style={styles.label}>Nume dispozitiv (optional)</Text>
            <TextInput
              accessibilityLabel="Nume dispozitiv (optional)"
              autoCapitalize="none"
              editable={!busy}
              maxLength={64}
              placeholder="Ex. telefonul meu"
              placeholderTextColor={authColors.muted}
              value={name}
              onChangeText={setName}
              style={styles.input}
            />
          </View>
        )}
        <AuthError message={error} />
        {saved && <Text accessibilityLiveRegion="polite" style={styles.feedback}>Cheia de acces a fost adaugata.</Text>}
        {adapter && <AuthButton label={busy ? 'Se adauga…' : 'Adauga Passkey'} onPress={busy ? undefined : submit} />}
      </AuthStep>
    </Modal>
  );
}

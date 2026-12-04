import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ColorPressable } from './ColorPressable';
import { corners } from './corners';
import { maskDeadline, parseDeadline, todayDate } from './taskDeadline';
import type { TeamGroup } from './TeamsScreen';
import { colors, groupTone, identityTone } from './theme';
import { WorkspaceIcon } from './WorkspaceUI';

export type TaskRecipient =
  | { kind: 'user'; username: string }
  | { kind: 'group'; group: Omit<TeamGroup, 'activeTasks'> };

export type TaskDraft = {
  title: string;
  description: string;
  deadline: string;
  recipient: TaskRecipient;
};

export function CreateTaskSheet({ username, groups, usernames = [], onClose, onCreate }: {
  username: string;
  groups: TeamGroup[];
  usernames?: string[];
  onClose: () => void;
  onCreate: (draft: TaskDraft) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateInput, setDateInput] = useState('');
  const [recipient, setRecipient] = useState<TaskRecipient | null>(null);
  const [error, setError] = useState('');
  const members = [...new Set([...usernames, ...groups.flatMap(group => group.members)])].filter(member => member !== username);
  const canSubmit = !!title.trim() && !!dateInput && recipient !== null;

  function submit() {
    if (!canSubmit || !recipient) return;
    const deadline = parseDeadline(dateInput);
    if (!deadline) {
      setError('Introdu o data valida in format ZZ/LL/AAAA.');
      return;
    }
    if (deadline < todayDate()) {
      setError('Alege data de azi sau o data viitoare.');
      return;
    }
    onCreate({ title: title.trim(), description: description.trim(), deadline, recipient });
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.backdrop}>
        <SafeAreaView accessibilityViewIsModal edges={['bottom']} style={styles.sheet}>
          <View pointerEvents="none" style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.rowContent}>
              <Text accessibilityRole="header" style={styles.heading}>Creeaza task</Text>
              <Text style={styles.body}>Alocare initiala 1/3 · Creator: {username}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Inchide" onPress={onClose} hitSlop={4} style={styles.close}>
              <WorkspaceIcon name="close" color={colors.navy} size={20} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.fields}>
            <View style={styles.field}>
              <Text style={styles.label}>Titlu *</Text>
              <TextInput accessibilityLabel="Titlu" maxLength={120} value={title} onChangeText={setTitle}
                placeholder="Introdu titlul task-ului" placeholderTextColor={colors.muted} style={styles.input} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Descriere (optional)</Text>
              <TextInput accessibilityLabel="Descriere (optional)" multiline maxLength={2000}
                value={description} onChangeText={setDescription} placeholder="Adauga detalii despre task"
                placeholderTextColor={colors.muted} style={[styles.input, styles.description]} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Termen limita *</Text>
              <TextInput accessibilityLabel="Termen limita, ZZ/LL/AAAA" keyboardType="number-pad" value={dateInput}
                onChangeText={input => {
                  setDateInput(maskDeadline(input));
                  setError('');
                }}
                placeholder="ZZ/LL/AAAA" placeholderTextColor={colors.muted} style={styles.input} />
              {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
            </View>
            <View accessibilityRole="radiogroup" style={styles.field}>
              <Text style={styles.label}>Aloca catre *</Text>
              {members.map(member => {
                const roles = groups.filter(group => group.members.includes(member))
                  .map(group => `${group.leader === member ? 'Lider' : 'Membru'} ${group.name}`);
                const selected = recipient?.kind === 'user' && recipient.username === member;
                return (
                  <RecipientRow key={member} label={member} detail={roles.join(' · ')} kind="user" selected={selected}
                    tone={identityTone(member)} onPress={() => setRecipient({ kind: 'user', username: member })} />
                );
              })}
              {groups.map(group => {
                const disabled = group.members.includes(username);
                const selected = recipient?.kind === 'group' && recipient.group.name === group.name;
                return (
                  <RecipientRow key={group.name} label={`Grup: ${group.name}`}
                    detail={disabled ? 'Faci deja parte din acest grup.' : `Lider: ${group.leader} · Membri: ${group.members.length}`}
                    kind="team" disabled={disabled} selected={selected} tone={groupTone(group.name)}
                    onPress={() => setRecipient({
                      kind: 'group',
                      group: { name: group.name, leader: group.leader, members: group.members },
                    })} />
                );
              })}
            </View>
          </ScrollView>
          <ColorPressable accessibilityRole="button" accessibilityState={{ disabled: !canSubmit }} disabled={!canSubmit} onPress={submit}
            style={[styles.submit, !canSubmit && styles.disabled]} fill={colors.accent.ink} feedbackFill={colors.accent.inkPressed}>
            <WorkspaceIcon name="plus" color={colors.white} />
            <Text style={styles.submitLabel}>Creeaza si aloca task</Text>
          </ColorPressable>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function RecipientRow({ label, detail, kind, selected, disabled = false, tone, onPress }: {
  label: string;
  detail: string;
  kind: 'user' | 'team';
  selected: boolean;
  disabled?: boolean;
  tone: { tint: string; ink: string };
  onPress: () => void;
}) {
  return (
    <ColorPressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
      disabled={disabled} onPress={onPress} style={[styles.recipient, selected && styles.selected]}
      fill={disabled ? colors.selected : selected ? colors.accent.tint : colors.white} feedbackFill={colors.accent.subtle}>
      <View style={[styles.recipientIcon, { backgroundColor: tone.tint }]}>
        <WorkspaceIcon name={kind} color={tone.ink} />
      </View>
      <View style={styles.rowContent}>
        <Text style={styles.recipientTitle}>{label}</Text>
        <Text style={styles.body}>{detail}</Text>
      </View>
      {selected && <WorkspaceIcon name="checkCircle" color={colors.accent.ink} />}
    </ColorPressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#182D4F73' },
  sheet: {
    width: '100%', maxWidth: 560, maxHeight: '94%', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10,
    backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderCurve: 'continuous',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.slate },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, color: colors.navy },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.muted },
  close: {
    width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border, ...corners.icon,
  },
  scroll: { flexGrow: 0 },
  fields: { gap: 12 },
  field: { gap: 6 },
  label: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16, color: colors.navy },
  input: {
    minHeight: 44, paddingHorizontal: 14, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border, ...corners.card,
    fontFamily: 'Inter_400Regular', fontSize: 14, color: colors.navy,
  },
  description: { paddingVertical: 10, minHeight: 66, textAlignVertical: 'top' },
  error: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: colors.danger.ink },
  recipient: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 12, paddingVertical: 9,
    borderWidth: 1, borderColor: colors.border, ...corners.card,
  },
  selected: { borderColor: colors.accent.ink },
  recipientIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', ...corners.icon },
  rowContent: { flex: 1 },
  recipientTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18, color: colors.navy },
  submit: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, minHeight: 48, ...corners.control },
  submitLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18, color: colors.white },
  disabled: { opacity: 0.5 },
});

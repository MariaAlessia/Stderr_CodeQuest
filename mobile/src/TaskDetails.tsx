import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ColorPressable } from './ColorPressable';
import { corners } from './corners';
import type { Task } from './TasksScreen';
import { colors, groupTone, identityTone, surfaceShadow, taskStatus, taskTones, workspaceUsername } from './theme';
import { WorkspaceIcon } from './WorkspaceUI';

export function TaskDetails({ task, onBack, onComplete }: {
  task: Task;
  onBack: () => void;
  onComplete: (note: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  const completed = task.category === 'completed';
  const { group } = task;
  const assignee = group ? `Grup: ${group.name}` : task.assignee;
  const identity = group ? groupTone(group.name) : identityTone(task.assigneeUsername ?? workspaceUsername);
  const allocation = group ? identity : colors.info;
  const status = taskStatus(task);
  const deadlineTone = taskTones[status];
  const urgent = status === 'dueSoon' || status === 'overdue';
  const deadlineColor = status === 'active' ? colors.muted : deadlineTone.ink;

  function openConfirmation() {
    setNote('');
    setConfirming(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={[styles.contentWidth, styles.headerRow]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Inapoi la task-uri"
            onPress={onBack}
            style={styles.backButton}
          >
            <WorkspaceIcon name="back" color={colors.navy} size={20} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.heading}>Detalii task</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.details}>
        <View style={[styles.contentWidth, styles.panels]}>
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>{task.title}</Text>
            <View style={styles.metaRow}>
              <View style={[styles.allocationBadge, { backgroundColor: allocation.tint }]}>
                <Text style={[styles.allocationCount, { color: allocation.ink }]}>{task.allocations} alocari</Text>
              </View>
              <View style={[styles.deadline, status !== 'active' && [styles.deadlineBadge, { backgroundColor: deadlineTone.tint }]]}>
                <WorkspaceIcon name={urgent ? 'clock' : 'calendar'} size={14} color={deadlineColor} />
                <Text style={[styles.body, styles.assignee, { color: deadlineColor }]}>
                  {task.deadline === 'Fara termen' ? task.deadline : `Termen: ${task.deadline}`}
                </Text>
              </View>
            </View>
            {!!task.description && <Text style={styles.description}>{task.description}</Text>}
            <View style={styles.assignment}>
              <View style={[styles.assignmentIcon, { backgroundColor: group ? identity.tint : identity.ink }]}>
                {!group && task.initials ? (
                  <Text style={styles.avatarInitials}>{task.initials}</Text>
                ) : (
                  <WorkspaceIcon name={group ? 'team' : 'user'} color={group ? identity.ink : colors.white} />
                )}
              </View>
              <View style={styles.assignmentText}>
                <Text style={styles.emphasis}>{task.assignee}</Text>
                {group && (
                  <Text style={styles.body}>Lider: {group.leader} · Membri: {group.members.join(', ')}</Text>
                )}
              </View>
            </View>
          </View>

          <View style={styles.historySection}>
            <Text accessibilityRole="header" style={[styles.emphasis, styles.historyHeading]}>
              Istoric alocari
            </Text>
            <View style={styles.card}>
              {task.history.map((event, index) => (
                <View key={event.label} style={styles.historyRow}>
                  <View style={[styles.timeline, event.current && styles.currentTimeline]}>
                    <View style={[styles.timelineRing, event.current && styles.currentRing]}>
                      <View style={[styles.timelineDot, event.current && styles.currentDot]} />
                    </View>
                    {index < task.history.length - 1 && (
                      <View style={styles.timelineLine}>
                        <Svg width={2} height="100%" style={StyleSheet.absoluteFill} accessible={false}>
                          <Defs>
                            <LinearGradient id={`allocation-line-${index}`} x1="0%" y1="0%" x2="0%" y2="100%">
                              <Stop offset="0%" stopColor={colors.slate} />
                              <Stop offset="100%" stopColor={task.history[index + 1].current ? colors.accent.pressed : colors.border} />
                            </LinearGradient>
                          </Defs>
                          <Rect width={2} height="100%" fill={`url(#allocation-line-${index})`} />
                        </Svg>
                      </View>
                    )}
                  </View>
                  <View style={[styles.historyEntry, event.current && styles.currentEntry]}>
                    <View style={styles.allocationRow}>
                      <Text style={[styles.emphasis, styles.assignee]}>{event.actor}</Text>
                      <Text style={[styles.historyMeta, event.current && styles.currentMeta]}>
                        {event.label}{event.current ? ' · Curent' : ''}
                      </Text>
                    </View>
                    <Text style={styles.body}>{event.detail}</Text>
                    <Text style={styles.historyMeta}>{event.date}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {completed ? (
            <View style={styles.card}>
              <View style={styles.buttonRow}>
                <WorkspaceIcon name="checkCircle" color={colors.success.ink} />
                <Text style={styles.completedLabel}>Finalizat</Text>
              </View>
              {!!task.completionNote && (
                <View style={styles.noteGroup}>
                  <Text style={styles.noteLabel}>Nota finalizare</Text>
                  <Text style={styles.body}>{task.completionNote}</Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.taskActions}>
              <ColorPressable
                accessibilityRole="button"
                onPress={openConfirmation}
                style={[styles.primaryButton, styles.finishTaskButton]}
                fill={colors.accent.ink}
                feedbackFill={colors.accent.inkPressed}
              >
                <WorkspaceIcon name="checkCircle" color="#FFFFFF" />
                <Text style={styles.primaryLabel}>Marcheaza ca finalizat</Text>
              </ColorPressable>
              {group && (
                <View style={styles.card}>
                  <Text style={styles.body}>
                    Doar liderul grupului ({group.leader}) poate delega acest task. Tu il poti marca drept finalizat.
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={confirming}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setConfirming(false)}
      >
        <SafeAreaView style={styles.overlay}>
          <KeyboardAvoidingView style={styles.screenSpace} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View accessibilityViewIsModal style={styles.dialog}>
                <View style={styles.intro}>
                  <View style={styles.dialogTop}>
                    <Text accessibilityRole="header" style={styles.heading}>Marchezi task-ul ca finalizat?</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Inchide"
                      onPress={() => setConfirming(false)}
                      style={styles.closeButton}
                    >
                      <WorkspaceIcon name="close" color={colors.navy} />
                    </Pressable>
                  </View>
                  <Text style={styles.body}>
                    Task-ul va aparea in <Text style={styles.emphasis}>Finalizate</Text> si vei vedea o notificare in aplicatie.
                  </Text>
                </View>

                <View style={styles.summary}>
                  <Text style={styles.summaryTitle}>{task.title}</Text>
                  <View style={styles.allocationRow}>
                    <Text style={[styles.body, styles.assignee]}>{assignee}</Text>
                    <Text style={styles.allocationCount}>{task.allocations} alocari</Text>
                  </View>
                </View>

                <View style={styles.noteGroup}>
                  <Text style={styles.noteLabel}>Nota finalizare (optional)</Text>
                  <View style={styles.noteField}>
                    <TextInput
                      accessibilityLabel="Nota finalizare (optional)"
                      multiline
                      value={note}
                      onChangeText={setNote}
                      placeholder="Dummy text pentru nota de finalizare."
                      placeholderTextColor={colors.muted}
                      style={styles.noteInput}
                    />
                  </View>
                </View>

                <ColorPressable
                  accessibilityRole="button"
                  onPress={() => onComplete(note)}
                  style={[styles.primaryButton, styles.confirmButton]}
                  fill={colors.success.ink}
                  feedbackFill={colors.success.inkPressed}
                >
                  <View style={styles.confirmIcon}>
                    <WorkspaceIcon name="checkCircle" color={colors.success.ink} size={17} />
                  </View>
                  <Text style={styles.primaryLabel}>Confirma finalizarea</Text>
                </ColorPressable>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  screenSpace: { flex: 1 },
  contentWidth: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { borderBottomWidth: 1, borderColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 20 },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    ...corners.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  details: { padding: 20 },
  panels: { gap: 16 },
  card: {
    gap: 8,
    padding: 16,
    ...corners.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    boxShadow: surfaceShadow,
    overflow: 'hidden',
  },
  title: { color: colors.navy, fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30, includeFontPadding: false },
  heading: { color: colors.navy, fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, includeFontPadding: false, flexShrink: 1 },
  body: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, includeFontPadding: false },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  allocationBadge: {
    ...corners.badge,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  deadline: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 6 },
  deadlineBadge: { ...corners.badge, paddingHorizontal: 8, paddingVertical: 3 },
  description: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, paddingVertical: 4 },
  assignment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  assignmentIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  avatarInitials: { color: colors.white, fontFamily: 'Inter_500Medium', fontSize: 12 },
  assignmentText: { flex: 1 },
  historySection: { gap: 10 },
  historyHeading: { color: colors.muted },
  historyRow: { flexDirection: 'row', gap: 12 },
  timeline: { width: 12, alignItems: 'center', paddingTop: 4 },
  currentTimeline: { paddingTop: 10 },
  timelineRing: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  currentRing: { backgroundColor: colors.accent.tint },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.slate },
  currentDot: { backgroundColor: colors.accent.ink },
  timelineLine: { flex: 1, width: 2, marginTop: 4, backgroundColor: colors.border },
  historyEntry: { flex: 1, gap: 2, paddingBottom: 8 },
  currentEntry: {
    ...corners.control,
    backgroundColor: colors.accent.subtle,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    overflow: 'hidden',
  },
  historyMeta: { color: colors.muted, fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  currentMeta: { color: colors.navy },
  taskActions: { gap: 12 },
  finishTaskButton: { minHeight: 56 },
  overlay: { flex: 1, backgroundColor: 'rgba(24, 45, 79, 0.45)' },
  modalContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: {
    width: '100%',
    maxWidth: 420,
    padding: 20,
    gap: 16,
    ...corners.dialog,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 12px 28px rgba(24, 45, 79, 0.18)',
    overflow: 'hidden',
  },
  dialogTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  closeButton: {
    width: 36,
    height: 36,
    flexShrink: 0,
    ...corners.icon,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  intro: { gap: 6 },
  emphasis: { color: colors.navy, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20 },
  summary: {
    padding: 14,
    gap: 6,
    ...corners.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.selected,
    overflow: 'hidden',
  },
  summaryTitle: { color: colors.navy, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, includeFontPadding: false },
  allocationRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  assignee: { flexShrink: 1 },
  allocationCount: { color: colors.navy, fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  noteGroup: { gap: 6 },
  noteLabel: { color: colors.muted, fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16, includeFontPadding: false },
  noteField: {
    ...corners.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  noteInput: {
    minHeight: 64,
    padding: 12,
    color: colors.navy,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryButton: {
    ...corners.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  primaryLabel: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, textAlign: 'center', flexShrink: 1 },
  confirmButton: { marginTop: 4 },
  confirmIcon: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.success.tint, justifyContent: 'center', alignItems: 'center' },
  completedLabel: { color: colors.success.ink, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20 },
});

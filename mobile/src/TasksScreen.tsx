import { useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ColorPressable } from './ColorPressable';
import { corners } from './corners';
import { ensureKeyPackages } from './keysApi';
import { syncMlsInbox } from './mlsApi';
import { NotificationsList, sampleNotifications } from './NotificationsList';
import { TaskDetails } from './TaskDetails';
import {
  completeEncryptedTask,
  type DecryptedTask,
  fetchMe,
  fetchTasks,
} from './tasksApi';
import { colors, groupTone, identityTone, surfaceShadow, taskStatus, taskTones, workspaceUsername } from './theme';
import { WorkspaceIcon } from './WorkspaceUI';

const categories = [
  { id: 'mine', label: 'Proprii' },
  { id: 'tracked', label: 'Urmarite' },
  { id: 'completed', label: 'Finalizate' },
] as const;

type Category = typeof categories[number]['id'];
type AllocationEvent = {
  actor: string;
  label: string;
  detail: string;
  date: string;
  current?: boolean;
};

export type Task = {
  id: number;
  category: Category;
  title: string;
  allocations: string;
  assignee: string;
  assigneeUsername?: string;
  group?: { name: string; leader: string; members: string[] };
  initials?: string;
  deadline: string;
  deadlineAt?: number;
  description?: string;
  history: AllocationEvent[];
  overdue?: boolean;
  completionNote?: string;
};

const dummyDescription = 'Dummy text pentru descrierea task-ului. Dummy text pentru exemplul din aplicatie.';
const dummyCreated = {
  actor: '@dummy01',
  label: 'Creator task',
  detail: 'Dummy text pentru crearea task-ului.',
  date: '3 decembrie, 10:15',
};
const dummyAssignment = {
  actor: '@dummy02',
  label: 'Alocare 1/3',
  detail: 'Dummy text pentru alocarea initiala.',
  date: '3 decembrie, 10:15',
};

const sampleTasks: Task[] = [
  {
    id: 1,
    category: 'mine',
    title: 'Dummy task 01',
    allocations: '1/3',
    assignee: 'Alocat tie: @dummy02',
    assigneeUsername: workspaceUsername,
    initials: 'DU',
    deadline: '5 decembrie, 14:00',
    deadlineAt: Date.parse('2026-12-05T14:00:00+02:00'),
    description: dummyDescription,
    history: [dummyCreated, { ...dummyAssignment, current: true }],
  },
  {
    id: 2,
    category: 'mine',
    title: 'Dummy task 02',
    allocations: '2/3',
    assignee: 'Alocat grupului tau: Dummy',
    group: { name: 'Dummy', leader: '@dummy02', members: ['@dummy01', '@dummy02', '@dummy03'] },
    deadline: '7 decembrie, 16:00',
    deadlineAt: Date.parse('2026-12-07T16:00:00+02:00'),
    description: dummyDescription,
    history: [dummyCreated, dummyAssignment, {
      actor: 'Grupul Dummy',
      label: 'Alocare 2/3',
      detail: 'Dummy text pentru delegare (lider: @dummy02).',
      date: '4 decembrie, 09:30',
      current: true,
    }],
  },
  {
    id: 3,
    category: 'tracked',
    title: 'Dummy task 03',
    allocations: '2/3',
    assignee: 'La grupul Dummy 02',
    group: { name: 'Dummy 02', leader: '@dummy04', members: ['@dummy04', '@dummy05'] },
    deadline: '3 decembrie, 17:00',
    deadlineAt: Date.parse('2026-12-03T17:00:00+02:00'),
    description: dummyDescription,
    history: [dummyCreated, dummyAssignment, {
      actor: 'Grupul Dummy 02',
      label: 'Alocare 2/3',
      detail: 'Dummy text pentru delegare (lider: @dummy04).',
      date: '3 decembrie, 12:00',
      current: true,
    }],
    overdue: true,
  },
  {
    id: 4,
    category: 'tracked',
    title: 'Dummy task 04',
    allocations: '3/3',
    assignee: 'La @dummy03',
    assigneeUsername: '@dummy03',
    initials: 'DU',
    deadline: '8 decembrie, 12:00',
    deadlineAt: Date.parse('2026-12-08T12:00:00+02:00'),
    description: dummyDescription,
    history: [dummyCreated, dummyAssignment, {
      actor: 'Grupul Dummy',
      label: 'Alocare 2/3',
      detail: 'Dummy text pentru delegare.',
      date: '3 decembrie, 13:15',
    }, {
      actor: '@dummy03',
      label: 'Alocare 3/3',
      detail: 'Dummy text pentru alocarea curenta.',
      date: '3 decembrie, 16:45',
      current: true,
    }],
  },
];

function taskTimestamp() {
  const now = new Date();
  const date = now.toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' });
  const time = now.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date}, ${time}`;
}

function TaskCard({ task, onPress }: { task: Task; onPress: () => void }) {
  const overdue = task.overdue && task.category !== 'completed';
  const status = taskStatus(task);
  const tone = taskTones[status];
  const urgent = status === 'overdue' || status === 'dueSoon';
  const deadlineColor = urgent ? tone.ink : colors.muted;
  const identity = task.group ? groupTone(task.group.name) : identityTone(task.assigneeUsername ?? workspaceUsername);
  const allocation = task.group ? identity : colors.info;
  return (
    <ColorPressable accessibilityRole="button" onPress={onPress} style={styles.card} fill={colors.white} feedbackFill={colors.accent.subtle}>
      <View pointerEvents="none" style={[styles.statusRail, { backgroundColor: tone.marker }]} />
      <View style={styles.cardTitleRow}>
        <Text style={styles.cardTitle}>{task.title}</Text>
        <View style={[styles.badge, { backgroundColor: allocation.tint }]}>
          <Text style={[styles.badgeLabel, { color: allocation.ink }]}>{task.allocations} alocari</Text>
        </View>
      </View>
      <View style={styles.assignee}>
        <View style={[styles.assigneeIcon, { backgroundColor: task.initials ? identity.ink : identity.tint }]}>
          {task.initials ? (
            <Text style={styles.initials}>{task.initials}</Text>
          ) : (
            <WorkspaceIcon name="team" color={identity.ink} size={15} />
          )}
        </View>
        <Text style={[styles.label, styles.shrink]}>{task.assignee}</Text>
      </View>
      <View style={styles.deadline}>
        <View style={[styles.deadlineLabel, urgent && [styles.urgentDeadline, { backgroundColor: tone.tint }]]}>
          <WorkspaceIcon name={urgent ? 'clock' : 'calendar'} color={deadlineColor} size={14} />
          <Text style={[styles.deadlineText, { color: deadlineColor }, urgent && styles.urgentText]}>
            {overdue ? 'Termen depasit · ' : ''}{task.deadline}
          </Text>
        </View>
        <WorkspaceIcon name="chevron" size={16} />
      </View>
    </ColorPressable>
  );
}

export function TasksScreen({ accessToken, onExit, onOpenSecurity }: { accessToken?: string; onExit: () => void; onOpenSecurity: () => void }) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [{ tasks, notifications }, setWorkspace] = useState({ tasks: sampleTasks, notifications: sampleNotifications });
  const [meUsername, setMeUsername] = useState<string | null>(null);
  const [serverTasksById, setServerTasksById] = useState<Record<number, DecryptedTask>>({});
  const [category, setCategory] = useState<Category>('mine');
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const selectedTask = tasks.find(task => task.id === selectedTaskId);
  const visibleTasks = tasks.filter(task => task.category === category);
  const hasUnread = notifications.some(notification => !notification.read);

  useEffect(() => {
    if (!accessToken) {
      return;
    }
    let cancelled = false;

    async function syncBackend() {
      try {
        const me = await fetchMe(accessToken!);
        if (cancelled) {
          return;
        }
        setMeUsername(me.username);

        await Promise.allSettled([
          ensureKeyPackages(accessToken!, me.username),
          syncMlsInbox(accessToken!, me.username),
        ]);

        const remoteTasks = await fetchTasks(accessToken!, me.username);
        if (cancelled || remoteTasks.length === 0) {
          return;
        }

        const byId: Record<number, DecryptedTask> = {};
        const mapped: Task[] = remoteTasks.map(item => {
          byId[item.id] = item;
          const p = item.payload;
          const lastHop = item.chain[item.chain.length - 1];
          const isMine = lastHop?.to_user_id === me.id;
          return {
            id: item.id,
            category: p.status === 'completed' ? 'completed' : isMine ? 'mine' : 'tracked',
            title: p.title,
            allocations: `${p.position}/3`,
            assignee: isMine ? 'Alocat tie' : `Alocat utilizator #${lastHop?.to_user_id ?? item.creator_id}`,
            assigneeUsername: isMine ? me.username : undefined,
            deadline: p.deadline,
            deadlineAt: p.deadlineAt,
            description: p.description,
            history: p.history,
            completionNote: p.completionNote,
          };
        });

        setServerTasksById(byId);
        setWorkspace(current => ({ ...current, tasks: mapped }));
      } catch {
        // Keep demo tasks if backend or native OpenMLS module is unavailable.
      }
    }

    syncBackend();
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedTaskId !== null) {
        setSelectedTaskId(null);
      } else if (showNotifications) {
        setShowNotifications(false);
      } else {
        onExit();
      }
      return true;
    });
    return () => subscription.remove();
  }, [onExit, selectedTaskId, showNotifications]);

  function markNotificationRead(id: number) {
    setWorkspace(current => ({
      ...current,
      notifications: current.notifications.map(item => item.id === id ? { ...item, read: true } : item),
    }));
  }

  function completeTask(id: number, note: string) {
    const date = taskTimestamp();
    const remoteTask = serverTasksById[id];
    if (accessToken && meUsername && remoteTask) {
      void completeEncryptedTask(accessToken, meUsername, remoteTask, note).catch(() => {});
    }

    setWorkspace(current => {
      const task = current.tasks.find(item => item.id === id);
      if (!task || task.category === 'completed') {
        return current;
      }

      const completedTask: Task = { ...task, category: 'completed', completionNote: note.trim() };
      return {
        tasks: current.tasks.map(item => item.id === id ? completedTask : item),
        notifications: [{
          id: current.notifications.length + 1,
          icon: 'checked',
          tone: 'success',
          message: `Ai finalizat «${task.title}».`,
          date,
          read: false,
        }, ...current.notifications],
      };
    });
    setCategory('completed');
    setSelectedTaskId(null);
  }

  function createTask() {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      return;
    }
    const date = taskTimestamp();
    setWorkspace(current => ({
      ...current,
      tasks: [{
        id: current.tasks.length + 1,
        category: 'mine',
        title: trimmedTitle,
        allocations: '1/1',
        assignee: 'Alocat tie',
        assigneeUsername: workspaceUsername,
        initials: 'DU',
        deadline: 'Fara termen',
        history: [{ actor: 'Tu', label: 'Creator task', detail: 'Ai creat task-ul.', date }],
      }, ...current.tasks],
    }));
    setCategory('mine');
    setCreating(false);
  }

  if (selectedTask) {
    return (
      <TaskDetails
        key={selectedTask.id}
        task={selectedTask}
        onBack={() => setSelectedTaskId(null)}
        onComplete={note => completeTask(selectedTask.id, note)}
      />
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <View style={[styles.contentWidth, styles.headerContent]}>
          <View style={styles.headerRow}>
            <View style={styles.headerTitle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Optiuni spatiu demo"
                hitSlop={6}
                style={[styles.avatar, { backgroundColor: identityTone(workspaceUsername).ink }]}
                onPress={() => Alert.alert('Spatiu demo', undefined, [
                  { text: 'Inchide', style: 'cancel' },
                  { text: 'Securitate', onPress: onOpenSecurity },
                  { text: 'Inapoi la bun venit', onPress: onExit },
                ])}
              >
                <Text style={styles.avatarText}>DU</Text>
              </Pressable>
              <Text accessibilityRole="header" style={styles.pageTitle}>
                {showNotifications ? 'Notificari' : 'Task-uri'}
              </Text>
            </View>
            {!showNotifications && (
              <ColorPressable accessibilityRole="button" style={[styles.newButton, styles.newButtonShadow]} fill={colors.accent.ink} feedbackFill={colors.accent.inkPressed} onPress={() => {
                setTitle('');
                setCreating(true);
              }}>
                <WorkspaceIcon name="plus" color="#FFFFFF" />
                <Text style={styles.buttonText}>Task nou</Text>
              </ColorPressable>
            )}
          </View>
          {!showNotifications && (
            <View accessibilityRole="tablist" accessibilityLabel="Categorii task-uri" style={styles.tabs}>
              {categories.map(tab => (
                <ColorPressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: category === tab.id }}
                  style={styles.tab}
                  fill={category === tab.id ? colors.accent.tint : colors.white}
                  feedbackFill={colors.accent.subtle}
                  onPress={() => setCategory(tab.id)}
                >
                  <Text style={[styles.label, styles.tabLabel, category === tab.id ? styles.tabActive : styles.muted]}>{tab.label}</Text>
                  {category === tab.id && <View pointerEvents="none" style={styles.tabMarker} />}
                </ColorPressable>
              ))}
            </View>
          )}
        </View>
      </View>

      <ScrollView key={showNotifications ? 'notifications' : category} style={styles.list} contentContainerStyle={styles.listContent}>
        <View style={styles.contentWidth}>
          {showNotifications ? (
            <NotificationsList notifications={notifications} onRead={markNotificationRead} />
          ) : (
            <View style={styles.cards}>
              {visibleTasks.length > 0 ? visibleTasks.map(task => (
                <TaskCard key={task.id} task={task} onPress={() => setSelectedTaskId(task.id)} />
              )) : (
                <View style={styles.emptyState}>
                  <WorkspaceIcon name="checkCircle" color={colors.accent.ink} size={22} />
                  <Text style={styles.empty}>
                    {category === 'completed' ? 'Nu ai task-uri finalizate.' : 'Nu ai task-uri in aceasta categorie.'}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <View style={[styles.contentWidth, styles.navigation]} accessibilityRole="tablist" accessibilityLabel="Navigare principala">
          <ColorPressable
            accessibilityRole="tab"
            accessibilityState={{ selected: !showNotifications }}
            style={styles.navItem}
            fill={showNotifications ? colors.white : colors.accent.subtle}
            feedbackFill={colors.accent.tint}
            onPress={() => setShowNotifications(false)}
          >
            {!showNotifications && <View pointerEvents="none" style={styles.navMarker} />}
            <WorkspaceIcon name="checked" color={showNotifications ? colors.muted : colors.accent.ink} />
            <Text style={[styles.navLabel, !showNotifications && styles.navActive]}>Task-uri</Text>
          </ColorPressable>
          <Pressable accessibilityRole="tab" disabled style={styles.navItem}>
            <WorkspaceIcon name="team" />
            <Text style={styles.navLabel}>Echipa</Text>
          </Pressable>
          <ColorPressable
            accessibilityRole="tab"
            accessibilityLabel={hasUnread ? 'Notificari, ai notificari noi' : 'Notificari'}
            accessibilityState={{ selected: showNotifications }}
            style={styles.navItem}
            fill={showNotifications ? colors.accent.subtle : colors.white}
            feedbackFill={colors.accent.tint}
            onPress={() => setShowNotifications(true)}
          >
            {showNotifications && <View pointerEvents="none" style={styles.navMarker} />}
            <View>
              <WorkspaceIcon name="bell" color={showNotifications ? colors.accent.ink : colors.muted} />
              {hasUnread && <View style={styles.dot} />}
            </View>
            <Text style={[styles.navLabel, showNotifications && styles.navActive]}>Notificari</Text>
          </ColorPressable>
        </View>
      </SafeAreaView>

      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.cardTitle}>Task nou</Text>
            <View style={styles.titleField}>
              <TextInput
                accessibilityLabel="Titlul task-ului"
                autoFocus
                maxLength={120}
                onChangeText={setTitle}
                onSubmitEditing={createTask}
                placeholder="Dummy task"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                style={styles.titleInput}
                value={title}
              />
            </View>
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setCreating(false)}>
                <Text style={styles.label}>Anuleaza</Text>
              </Pressable>
              <ColorPressable
                accessibilityRole="button"
                disabled={!title.trim()}
                onPress={createTask}
                style={[styles.newButton, !title.trim() && styles.disabled]}
                fill={colors.accent.ink}
                feedbackFill={colors.accent.inkPressed}
              >
                <Text style={styles.buttonText}>Adauga</Text>
              </ColorPressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  contentWidth: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { borderBottomWidth: 2, borderColor: colors.accent.base },
  headerContent: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 11, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerTitle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pageTitle: {
    flexShrink: 1,
    fontFamily: 'Inter_700Bold',
    fontSize: 24,
    lineHeight: 30,
    color: colors.navy,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#FFFFFF' },
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    ...corners.control,
  },
  newButtonShadow: { boxShadow: surfaceShadow },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18, color: '#FFFFFF' },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderWidth: 1,
    ...corners.control,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
    ...corners.tab,
  },
  tabLabel: { textAlign: 'center' },
  tabActive: { fontFamily: 'Inter_700Bold' },
  tabMarker: { position: 'absolute', bottom: 3, width: 14, height: 2, borderRadius: 2, backgroundColor: colors.accent.ink },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    color: colors.navy,
    includeFontPadding: false,
  },
  muted: { color: colors.muted },
  shrink: { flexShrink: 1 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 20, paddingVertical: 16 },
  cards: { gap: 12 },
  card: {
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...corners.card,
    boxShadow: surfaceShadow,
    overflow: 'hidden',
  },
  statusRail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: {
    flexShrink: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 18,
    lineHeight: 24,
    color: colors.navy,
    includeFontPadding: false,
  },
  badge: {
    flexShrink: 0,
    ...corners.badge,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
  },
  assignee: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  assigneeIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontFamily: 'Inter_500Medium', fontSize: 12, color: colors.white },
  deadline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  deadlineLabel: { flexDirection: 'row', flexShrink: 1, alignItems: 'center', gap: 4 },
  urgentDeadline: { ...corners.badge, paddingHorizontal: 8, paddingVertical: 2 },
  deadlineText: {
    flexShrink: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
  },
  urgentText: { fontFamily: 'Inter_600SemiBold' },
  emptyState: { alignItems: 'center', gap: 8, padding: 16 },
  empty: { fontFamily: 'Inter_400Regular', color: colors.muted, textAlign: 'center' },
  footer: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: colors.border },
  navigation: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 4,
    ...corners.tab,
  },
  navLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    color: colors.muted,
  },
  navActive: { color: colors.accent.ink, fontFamily: 'Inter_600SemiBold' },
  navMarker: { position: 'absolute', top: 2, width: 16, height: 2, borderRadius: 2, backgroundColor: colors.accent.ink },
  dot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger.ink,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#182D4F66',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    padding: 20,
    gap: 16,
    ...corners.dialog,
    backgroundColor: '#FFFFFF',
  },
  titleField: {
    borderWidth: 1,
    ...corners.control,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  titleInput: {
    minHeight: 46,
    paddingHorizontal: 12,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    color: colors.navy,
  },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 16 },
  disabled: { opacity: 0.5 },
});

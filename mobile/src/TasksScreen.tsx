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
import { corners } from './corners';
import { NotificationsList, sampleNotifications } from './NotificationsList';
import { workspaceColors, WorkspaceIcon } from './WorkspaceUI';

const colors = {
  ...workspaceColors,
  overdue: '#A46524',
};

const categories = [
  { id: 'mine', label: 'Ale mele' },
  { id: 'tracked', label: 'Urmărite' },
  { id: 'completed', label: 'Finalizate' },
] as const;

type Category = typeof categories[number]['id'];
type Task = {
  id: number;
  category: Category;
  title: string;
  allocations: string;
  assignee: string;
  initials?: string;
  deadline: string;
  overdue?: boolean;
};

const sampleTasks: Task[] = [
  {
    id: 1,
    category: 'mine',
    title: 'Verifică agenda ședinței',
    allocations: '1/3',
    assignee: 'Alocat ție',
    initials: 'AL',
    deadline: '5 decembrie, 14:00',
  },
  {
    id: 2,
    category: 'mine',
    title: 'Pregătește materialele de prezentare',
    allocations: '2/3',
    assignee: 'Alocat grupului tău: Design',
    deadline: '7 decembrie, 16:00',
  },
  {
    id: 3,
    category: 'tracked',
    title: 'Revizuiește specificațiile API',
    allocations: '2/3',
    assignee: 'La grupul Produs',
    deadline: '3 decembrie, 17:00',
    overdue: true,
  },
  {
    id: 4,
    category: 'tracked',
    title: 'Actualizează planul proiectului',
    allocations: '3/3',
    assignee: 'La @andrei',
    initials: 'AN',
    deadline: '8 decembrie, 12:00',
  },
];

function TaskCard({ task, onPress }: { task: Task; onPress: () => void }) {
  const overdue = task.overdue && task.category !== 'completed';
  const deadlineColor = overdue ? colors.overdue : colors.muted;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.card}>
      <View style={styles.cardTitleRow}>
        <Text style={styles.cardTitle}>{task.title}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeLabel}>{task.allocations} alocări</Text>
        </View>
      </View>
      <View style={styles.assignee}>
        <View style={[styles.assigneeIcon, task.initials && styles.round]}>
          {task.initials ? (
            <Text style={styles.initials}>{task.initials}</Text>
          ) : (
            <WorkspaceIcon name="team" color={colors.navy} size={15} />
          )}
        </View>
        <Text style={[styles.label, styles.shrink]}>{task.assignee}</Text>
      </View>
      <View style={styles.deadline}>
        <WorkspaceIcon name={overdue ? 'clock' : 'calendar'} color={deadlineColor} size={14} />
        <Text style={[styles.deadlineText, { color: deadlineColor }, overdue && styles.overdueText]}>
          {overdue ? 'Termen depășit · ' : ''}{task.deadline}
        </Text>
        <WorkspaceIcon name="chevron" size={16} />
      </View>
    </Pressable>
  );
}

export function TasksScreen({ onExit }: { onExit: () => void }) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState(sampleNotifications);
  const [category, setCategory] = useState<Category>('mine');
  const [tasks, setTasks] = useState(sampleTasks);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const visibleTasks = tasks.filter(task => task.category === category);
  const hasUnread = notifications.some(notification => !notification.read);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showNotifications) {
        setShowNotifications(false);
      } else {
        onExit();
      }
      return true;
    });
    return () => subscription.remove();
  }, [onExit, showNotifications]);

  function markNotificationRead(id: number) {
    setNotifications(items => items.map(item => item.id === id ? { ...item, read: true } : item));
  }

  function openTask(task: Task) {
    const close = { text: 'Închide', style: 'cancel' as const };
    const complete = {
      text: 'Marchează finalizat',
      onPress: () => {
        setTasks(items => items.map(item =>
          item.id === task.id ? { ...item, category: 'completed' } : item,
        ));
      },
    };
    Alert.alert(
      task.title,
      [task.assignee, task.deadline, `${task.allocations} alocări`].join('\n'),
      task.category === 'completed' ? [close] : [close, complete],
    );
  }

  function createTask() {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      return;
    }
    setTasks(items => [{
      id: items.length + 1,
      category: 'mine',
      title: trimmedTitle,
      allocations: '1/1',
      assignee: 'Alocat ție',
      initials: 'AL',
      deadline: 'Fără termen',
    }, ...items]);
    setCategory('mine');
    setCreating(false);
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <View style={[styles.contentWidth, styles.headerContent]}>
          <View style={styles.headerRow}>
            <View style={styles.headerTitle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Opțiuni spațiu demo"
                hitSlop={6}
                style={styles.avatar}
                onPress={() => Alert.alert('Spațiu demo', undefined, [
                  { text: 'Închide', style: 'cancel' },
                  { text: 'Înapoi la bun venit', onPress: onExit },
                ])}
              >
                <Text style={styles.avatarText}>AL</Text>
              </Pressable>
              <Text accessibilityRole="header" style={styles.pageTitle}>
                {showNotifications ? 'Notificări' : 'Task-uri'}
              </Text>
            </View>
            {!showNotifications && (
              <Pressable accessibilityRole="button" style={styles.newButton} onPress={() => {
                setTitle('');
                setCreating(true);
              }}>
                <WorkspaceIcon name="plus" color="#FFFFFF" />
                <Text style={styles.buttonText}>Task nou</Text>
              </Pressable>
            )}
          </View>
          {!showNotifications && (
            <View accessibilityRole="tablist" accessibilityLabel="Categorii task-uri" style={styles.tabs}>
              {categories.map(tab => (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: category === tab.id }}
                  style={[styles.tab, category === tab.id && styles.selected]}
                  onPress={() => setCategory(tab.id)}
                >
                  <Text style={[styles.label, styles.tabLabel, category !== tab.id && styles.muted]}>{tab.label}</Text>
                </Pressable>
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
                <TaskCard key={task.id} task={task} onPress={() => openTask(task)} />
              )) : (
                <Text style={styles.empty}>
                  {category === 'completed' ? 'Nu ai task-uri finalizate.' : 'Nu ai task-uri în această categorie.'}
                </Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <View style={[styles.contentWidth, styles.navigation]} accessibilityRole="tablist" accessibilityLabel="Navigare principală">
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: !showNotifications }}
            style={[styles.navItem, !showNotifications && styles.selected]}
            onPress={() => setShowNotifications(false)}
          >
            <WorkspaceIcon name="checked" color={showNotifications ? colors.muted : colors.navy} />
            <Text style={[styles.navLabel, !showNotifications && styles.navActive]}>Task-uri</Text>
          </Pressable>
          <Pressable accessibilityRole="tab" disabled style={styles.navItem}>
            <WorkspaceIcon name="team" />
            <Text style={styles.navLabel}>Echipă</Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={hasUnread ? 'Notificări, ai notificări noi' : 'Notificări'}
            accessibilityState={{ selected: showNotifications }}
            style={[styles.navItem, showNotifications && styles.selected]}
            onPress={() => setShowNotifications(true)}
          >
            <View>
              <WorkspaceIcon name="bell" color={showNotifications ? colors.navy : colors.muted} />
              {hasUnread && <View style={styles.dot} />}
            </View>
            <Text style={[styles.navLabel, showNotifications && styles.navActive]}>Notificări</Text>
          </Pressable>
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
                placeholder="Titlul task-ului"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                style={styles.titleInput}
                value={title}
              />
            </View>
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setCreating(false)}>
                <Text style={styles.label}>Anulează</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!title.trim()}
                onPress={createTask}
                style={[styles.newButton, !title.trim() && styles.disabled]}
              >
                <Text style={styles.buttonText}>Adaugă</Text>
              </Pressable>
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
  header: { borderBottomWidth: 1, borderColor: colors.border },
  headerContent: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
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
    backgroundColor: colors.navy,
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
    backgroundColor: colors.navy,
  },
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
  selected: { backgroundColor: colors.selected },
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
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    ...corners.card,
    overflow: 'hidden',
  },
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
    backgroundColor: colors.selected,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    includeFontPadding: false,
  },
  assignee: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  assigneeIcon: {
    width: 24,
    height: 24,
    ...corners.badge,
    backgroundColor: colors.selected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { borderRadius: 12, borderCurve: 'circular' },
  initials: { fontFamily: 'Inter_500Medium', fontSize: 12, color: colors.navy },
  deadline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  deadlineText: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
  },
  overdueText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16 },
  empty: { fontFamily: 'Inter_400Regular', color: colors.muted, textAlign: 'center', padding: 16 },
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
  navActive: { color: colors.navy },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.navy,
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

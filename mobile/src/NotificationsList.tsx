import { StyleSheet, Text, View } from 'react-native';
import { ColorPressable } from './ColorPressable';
import { corners } from './corners';
import { colors, surfaceShadow } from './theme';
import { WorkspaceIcon } from './WorkspaceUI';

type WorkspaceNotification = {
  id: number;
  icon: 'checked' | 'user' | 'team';
  tone: 'success' | 'info' | 'accent';
  message: string;
  date: string;
  read: boolean;
};

export const sampleNotifications: WorkspaceNotification[] = [
  {
    id: 1,
    icon: 'checked',
    tone: 'success',
    message: '@dummy02 a finalizat «Dummy task 05».',
    date: '4 decembrie, 15:10',
    read: false,
  },
  {
    id: 2,
    icon: 'user',
    tone: 'info',
    message: '@dummy01 ti-a alocat «Dummy task 01».',
    date: '4 decembrie, 14:32',
    read: false,
  },
  {
    id: 3,
    icon: 'team',
    tone: 'info',
    message: 'Grupul Dummy a primit «Dummy task 02».',
    date: '4 decembrie, 11:20',
    read: true,
  },
  {
    id: 4,
    icon: 'user',
    tone: 'accent',
    message: '@dummy03 a preluat «Dummy task 04».',
    date: '3 decembrie, 16:45',
    read: true,
  },
];

function NotificationCard({ notification, onRead }: {
  notification: WorkspaceNotification;
  onRead: (id: number) => void;
}) {
  const { id, icon, message, date, read } = notification;
  const tone = colors[notification.tone];
  const content = (
    <>
      <View style={[styles.iconBox, { backgroundColor: tone.tint }]}>
        <WorkspaceIcon name={icon} color={tone.ink} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.message}>{message}</Text>
        <Text style={styles.date}>{date}</Text>
      </View>
    </>
  );

  if (read) {
    return <View style={styles.card}>{content}</View>;
  }

  return (
    <ColorPressable
      accessibilityRole="button"
      accessibilityLabel={`${message} ${date}. Necitita.`}
      accessibilityHint="Marcheaza notificarea ca citita"
      onPress={() => onRead(id)}
      style={[styles.card, styles.unreadCard]}
      fill={colors.info.tint}
      feedbackFill={colors.info.subtle}
    >
      {content}
      <View style={styles.dot} />
    </ColorPressable>
  );
}

export function NotificationsList({ notifications, onRead }: {
  notifications: WorkspaceNotification[];
  onRead: (id: number) => void;
}) {
  const unread = notifications.filter(notification => !notification.read);
  const read = notifications.filter(notification => notification.read);

  return (
    <View style={styles.list}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Noi</Text>
        {unread.length ? unread.map(notification => (
          <NotificationCard key={notification.id} notification={notification} onRead={onRead} />
        )) : (
          <View style={styles.emptyState}>
            <WorkspaceIcon name="bell" color={colors.info.ink} size={16} />
            <Text style={styles.date}>Nu ai notificari noi.</Text>
          </View>
        )}
      </View>
      <View style={styles.separator} />
      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.heading, styles.readHeading]}>Citite</Text>
        {read.map(notification => (
          <NotificationCard key={notification.id} notification={notification} onRead={onRead} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  section: { gap: 10 },
  heading: {
    color: colors.navy,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  readHeading: { color: colors.muted },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderColor: colors.border,
    borderWidth: 1,
    ...corners.card,
    boxShadow: surfaceShadow,
    overflow: 'hidden',
  },
  unreadCard: { paddingRight: 34 },
  emptyState: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    ...corners.icon,
    overflow: 'hidden',
  },
  copy: { flex: 1, gap: 4 },
  message: {
    color: colors.navy,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    includeFontPadding: false,
  },
  date: {
    color: colors.muted,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
  },
  dot: {
    position: 'absolute',
    top: 22,
    right: 16,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.info.ink,
  },
});

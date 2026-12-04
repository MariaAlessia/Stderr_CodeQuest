import { Pressable, StyleSheet, Text, View } from 'react-native';
import { corners } from './corners';
import { workspaceColors as colors, WorkspaceIcon } from './WorkspaceUI';

type WorkspaceNotification = {
  id: number;
  icon: 'checked' | 'user' | 'team';
  message: string;
  date: string;
  read: boolean;
};

export const sampleNotifications: WorkspaceNotification[] = [
  {
    id: 1,
    icon: 'checked',
    message: '@maria a finalizat «Centralizează feedbackul».',
    date: '4 decembrie, 15:10',
    read: false,
  },
  {
    id: 2,
    icon: 'user',
    message: '@andra ți-a alocat «Verifică agenda ședinței».',
    date: '4 decembrie, 14:32',
    read: false,
  },
  {
    id: 3,
    icon: 'team',
    message: 'Grupul Design a primit «Pregătește materialele de prezentare».',
    date: '4 decembrie, 11:20',
    read: true,
  },
  {
    id: 4,
    icon: 'user',
    message: '@andrei a preluat «Actualizează planul proiectului».',
    date: '3 decembrie, 16:45',
    read: true,
  },
];

function NotificationCard({ notification, onRead }: {
  notification: WorkspaceNotification;
  onRead: (id: number) => void;
}) {
  const { id, icon, message, date, read } = notification;
  const content = (
    <>
      <View style={styles.iconBox}>
        <WorkspaceIcon name={icon} color={colors.navy} />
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${message} ${date}. Necitită.`}
      accessibilityHint="Marchează notificarea ca citită"
      onPress={() => onRead(id)}
      style={[styles.card, styles.unreadCard]}
    >
      {content}
      <View style={styles.dot} />
    </Pressable>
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
          <Text style={styles.date}>Nu ai notificări noi.</Text>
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
    overflow: 'hidden',
  },
  unreadCard: { backgroundColor: colors.selected, paddingRight: 34 },
  iconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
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
    backgroundColor: colors.navy,
  },
});

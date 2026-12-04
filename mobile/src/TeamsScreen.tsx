import { StyleSheet, Text, View } from 'react-native';
import { ColorPressable } from './ColorPressable';
import { corners } from './corners';
import { colors, groupTone, identityTone, surfaceShadow } from './theme';
import { WorkspaceIcon } from './WorkspaceUI';

export type TeamGroup = {
  name: string;
  leader: string;
  members: string[];
  activeTasks: number;
};

export function TeamsScreen({ groups, username, onExit }: {
  groups: TeamGroup[];
  username: string;
  onExit: () => void;
}) {
  const members = [...new Set([username, ...groups.flatMap(group => group.members)])];
  const activeGroups = groups.filter(group => group.activeTasks > 0);

  return (
    <View style={styles.sections}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Grupuri active</Text>
        {activeGroups.length === 0 && <Text style={styles.body}>Nu exista grupuri cu task-uri active.</Text>}
        {activeGroups.map(group => {
          const tone = groupTone(group.name);
          return (
            <View key={group.name} style={[styles.card, styles.groupCard]}>
              <View style={[styles.groupIcon, { backgroundColor: tone.tint }]}>
                <WorkspaceIcon name="team" color={tone.ink} size={20} />
              </View>
              <View style={styles.cardContent}>
                <View style={styles.groupTitleRow}>
                  <Text style={styles.groupTitle}>{group.name}</Text>
                  <View style={[styles.badge, { backgroundColor: tone.tint }]}>
                    <Text style={[styles.badgeText, { color: tone.ink }]}>
                      {group.activeTasks === 1 ? '1 task activ' : `${group.activeTasks} task-uri active`}
                    </Text>
                  </View>
                </View>
                <Text style={styles.body}>Lider: {group.leader} · Membri: {group.members.join(', ')}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Membri</Text>
        {members.map(member => {
          const handle = member.replace(/^@/, '');
          const name = handle.replace(/^dummy(\d+)$/, 'Dummy User $1');
          const avatar = handle.startsWith('dummy') ? 'DU' : [...handle].slice(0, 2).join('').toUpperCase();
          const isCurrent = member === username;
          const roles = groups.filter(group => group.members.includes(member))
            .map(group => `${group.leader === member ? 'Lider' : 'Membru'} ${group.name}`);
          if (isCurrent) roles.push('Cont curent');
          return (
            <View key={member} style={[styles.card, styles.memberCard, isCurrent && styles.currentCard]}>
              <View style={[styles.avatar, { backgroundColor: identityTone(member).ink }]}>
                <Text style={styles.avatarText}>{avatar}</Text>
              </View>
              <View style={styles.cardContent}>
                <Text style={styles.memberName}>{name === handle ? member : `${name} (${member})`}</Text>
                {roles.length > 0 && <Text style={styles.body}>{roles.join(' · ')}</Text>}
              </View>
            </View>
          );
        })}
      </View>
      <ColorPressable accessibilityRole="button" onPress={onExit} style={styles.exit}
        fill={colors.white} feedbackFill={colors.accent.subtle}>
        <WorkspaceIcon name="logout" color={colors.accent.ink} />
        <Text style={styles.memberName}>Deconectare</Text>
      </ColorPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 20 },
  section: { gap: 10 },
  heading: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, color: colors.navy },
  card: {
    flexDirection: 'row', borderWidth: 1, borderColor: colors.border, ...corners.card,
    backgroundColor: colors.white, boxShadow: surfaceShadow,
  },
  groupCard: { alignItems: 'flex-start', padding: 16, gap: 12 },
  memberCard: { alignItems: 'center', padding: 14, gap: 12, minHeight: 68 },
  currentCard: { borderColor: colors.accent.pressed, backgroundColor: colors.accent.subtle },
  groupIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', ...corners.icon },
  cardContent: { flex: 1, gap: 2 },
  groupTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  groupTitle: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20, color: colors.navy },
  badge: { paddingHorizontal: 8, paddingVertical: 2, ...corners.badge },
  badgeText: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.muted },
  memberName: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18, color: colors.navy },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: colors.white },
  exit: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 48, gap: 8,
    borderWidth: 1, borderColor: colors.border, ...corners.control, paddingHorizontal: 16, paddingVertical: 12,
  },
});

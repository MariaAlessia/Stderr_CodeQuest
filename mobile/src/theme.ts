export const colors = {
  navy: '#182D4F',
  muted: '#52647A',
  white: '#FFFFFF',
  background: '#F5F7FA',
  border: '#DCE3EB',
  selected: '#E8EEF6',
  slate: '#CBD5E1',
  accent: { base: '#14B8A6', pressed: '#0D9488', tint: '#CCFBF1', subtle: '#F0FDFA', ink: '#0F766E', inkPressed: '#115E59' },
  warning: { base: '#F59E0B', tint: '#FEF3C7', ink: '#92400E', marker: '#B45309' },
  danger: { base: '#EF4444', tint: '#FEE2E2', ink: '#B91C1C', marker: '#DC2626' },
  success: { base: '#10B981', tint: '#D1FAE5', ink: '#047857', inkPressed: '#065F46', marker: '#059669' },
  info: { base: '#3B82F6', tint: '#DBEAFE', subtle: '#EFF6FF', ink: '#1D4ED8' },
} as const;

export const surfaceShadow = '0px 1px 2px rgba(15, 23, 42, 0.06)';
export const feedbackDuration = 150;
export const workspaceUsername = '@dummy02';

const groupPalette = [
  { ink: '#4338CA', tint: '#E0E7FF' },
  { ink: '#6D28D9', tint: '#EDE9FE' },
  { ink: '#075985', tint: '#E0F2FE' },
];

const avatarPalette = [
  colors.accent,
  ...groupPalette,
  { ink: '#854D0E', tint: '#FEF9C3' },
  { ink: '#9F1239', tint: '#FFE4E6' },
  colors.success,
];

function identityHash(name: string) {
  const identity = name.trim().replace(/^@/, '').toLowerCase();
  let hash = 0;
  for (const character of identity) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  }
  return hash;
}

export function identityTone(username: string) {
  return avatarPalette[identityHash(username) % avatarPalette.length];
}

export function groupTone(name: string) {
  return groupPalette[identityHash(name) % groupPalette.length];
}

export function taskStatus(task: { category: string; overdue?: boolean; deadlineAt?: number }, now = Date.now()) {
  if (task.category === 'completed') return 'completed';
  const remaining = task.deadlineAt === undefined ? Infinity : task.deadlineAt - now;
  if (task.overdue || remaining <= 0) return 'overdue';
  if (remaining < 24 * 60 * 60 * 1000) return 'dueSoon';
  return 'active';
}

export const taskTones = {
  active: { ...colors.accent, marker: colors.accent.pressed },
  dueSoon: colors.warning,
  overdue: colors.danger,
  completed: colors.success,
};

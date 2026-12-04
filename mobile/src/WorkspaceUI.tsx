import Svg, { Path } from 'react-native-svg';
import { colors as workspaceColors } from './theme';

export { workspaceColors };

const icons = {
  back: 'M20 12H4m7-7-7 7 7 7',
  logout: 'M10 4H5v16h5m5-12 4 4-4 4m4-4H9',
  close: 'm6 6 12 12M18 6 6 18',
  checkCircle: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-13 0 3 3 5-6',
  user: 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20v-1a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1z',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2ZM3 10h18M7 3v4m10-4v4m-5 7h3v3h-3z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  team: 'M14 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2h12ZM11 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 13h5v-2a4 4 0 0 0-4-4m-3-10a3 3 0 1 1 0 6',
  checked: 'M21 11v1a9 9 0 1 1-5-8m-8 7 4 4L22 5',
  bell: 'M18 8a6 6 0 0 0-12 0c0 6-2 7-2 8h16c0-1-2-2-2-8ZM10 20a2 2 0 0 0 4 0',
};

export function WorkspaceIcon({ name, color = workspaceColors.muted, size = 18 }: {
  name: keyof typeof icons;
  color?: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={icons[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

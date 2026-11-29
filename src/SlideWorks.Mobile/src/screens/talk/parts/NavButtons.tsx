import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { NavButtonsProps } from './props';

// TODO: the real NavButtons.
export function NavButtons(props: NavButtonsProps) {
  void props;
  return <View testID={talkTestIds.navButtons} />;
}

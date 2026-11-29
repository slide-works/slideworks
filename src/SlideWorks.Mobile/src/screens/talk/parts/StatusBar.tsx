import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { StatusBarProps } from './props';

// TODO: the real StatusBar.
export function StatusBar(props: StatusBarProps) {
  void props;
  return <View testID={talkTestIds.statusBar} />;
}

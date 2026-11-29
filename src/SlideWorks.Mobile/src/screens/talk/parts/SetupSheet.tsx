import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { SetupSheetProps } from './props';

// TODO: the real SetupSheet.
export function SetupSheet(props: SetupSheetProps) {
  void props;
  return <View testID={talkTestIds.setupSheet} />;
}

import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { SlidesSheetProps } from './props';

// TODO: the real SlidesSheet.
export function SlidesSheet(props: SlidesSheetProps) {
  void props;
  return <View testID={talkTestIds.slidesSheet} />;
}

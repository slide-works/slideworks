import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { SubtitlesSheetProps } from './props';

// TODO: the real SubtitlesSheet.
export function SubtitlesSheet(props: SubtitlesSheetProps) {
  void props;
  return <View testID={talkTestIds.subtitlesSheet} />;
}

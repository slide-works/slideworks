import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { NotesProps } from './props';

// TODO: the real Notes.
export function Notes(props: NotesProps) {
  void props;
  return <View testID={talkTestIds.notes} />;
}

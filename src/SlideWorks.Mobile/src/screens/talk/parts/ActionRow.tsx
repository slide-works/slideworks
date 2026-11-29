import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { ActionRowProps } from './props';

// TODO: the real ActionRow.
export function ActionRow(props: ActionRowProps) {
  void props;
  return <View testID={talkTestIds.actionRow} />;
}

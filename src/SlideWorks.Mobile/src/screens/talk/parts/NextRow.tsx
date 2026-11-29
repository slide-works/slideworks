import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { NextRowProps } from './props';

// TODO: the real NextRow: the picture beside the next slide's headline.
export function NextRow({ picture }: NextRowProps) {
  return <View testID={talkTestIds.nextRow}>{picture}</View>;
}

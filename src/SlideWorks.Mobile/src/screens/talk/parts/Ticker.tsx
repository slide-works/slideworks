import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { TickerProps } from './props';

// TODO: the real Ticker.
export function Ticker(props: TickerProps) {
  void props;
  return <View testID={talkTestIds.ticker} />;
}

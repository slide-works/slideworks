import { StyleSheet, Text, View } from 'react-native';
import { space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { TickerProps } from './props';

export const tickerTextTestId = 'talk-ticker-text';
export const tickerQueuedTestId = 'talk-ticker-queued';

// The one line above Next: the latest words only, with no language marker (D13). Offline, it counts the lines waiting
// while the phone keeps listening. The root renders even with nothing to show, so the layout doesn't jump.
export function Ticker({ text, queued, offline }: TickerProps) {
  const { colors } = useTheme();
  return (
    <View testID={talkTestIds.ticker} style={styles.row}>
      {offline ? (
        <Text
          testID={tickerQueuedTestId}
          numberOfLines={1}
          style={[styles.text, { color: colors.muted }]}
        >
          {`${queued} lines waiting · still listening`}
        </Text>
      ) : (
        text !== null && (
          <Text
            testID={tickerTextTestId}
            numberOfLines={1}
            ellipsizeMode="head"
            style={[styles.text, { color: colors.text }]}
          >
            {text}
          </Text>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 24, justifyContent: 'center', paddingHorizontal: space.md },
  text: { fontSize: 13 },
});

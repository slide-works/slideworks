import { StyleSheet, Text, View } from 'react-native';
import { radius, space, type, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { TickerProps } from './props';

// The one line above the nav buttons: a dots marker, then the latest words only, with no language marker (D13).
// Offline, an amber-bordered line counts the lines waiting while the phone keeps listening. The root renders even with
// nothing to show, so the layout doesn't jump.
export function Ticker({ text, queued, offline }: TickerProps) {
  const { colors } = useTheme();
  return (
    <View testID={talkTestIds.ticker} style={styles.root}>
      {offline ? (
        <View
          style={[styles.line, { borderColor: colors.offline, backgroundColor: colors.raised }]}
        >
          <Text style={[styles.tag, { color: colors.offline }]}>OFFLINE</Text>
          <Text
            testID={talkTestIds.tickerQueued}
            numberOfLines={1}
            style={[styles.text, { color: colors.offline }]}
          >
            {`${queued} lines waiting · still listening`}
          </Text>
        </View>
      ) : (
        text !== null && (
          <View
            style={[styles.line, { borderColor: colors.subtitles, backgroundColor: colors.raised }]}
          >
            <Text style={[styles.dots, { color: colors.subtitles }]}>•••</Text>
            <Text
              testID={talkTestIds.tickerText}
              numberOfLines={1}
              ellipsizeMode="head"
              style={[styles.text, { color: colors.text }]}
            >
              {text}
            </Text>
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { minHeight: 36, justifyContent: 'center' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 36,
    paddingHorizontal: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  tag: { ...type.label },
  dots: { ...type.label },
  text: { ...type.small, flex: 1 },
});

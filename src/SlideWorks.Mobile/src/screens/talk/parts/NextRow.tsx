import { StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NextRowProps } from './props';

// The next row: the picture of what Next shows beside its headline, or the end of the deck.
export function NextRow({ picture, headline, last }: NextRowProps) {
  const styles = stylesFor(useTheme());
  return (
    <View testID={talkTestIds.nextRow} style={styles.row}>
      <View style={styles.picture}>{last ? null : picture}</View>
      <View style={styles.words}>
        <Text style={styles.label}>NEXT</Text>
        <Text testID={talkTestIds.nextHeadline} numberOfLines={2} style={styles.headline}>
          {last ? 'End of the deck' : (headline ?? '')}
        </Text>
      </View>
    </View>
  );
}

function stylesFor({ colors, space }: Theme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    picture: { width: 92, aspectRatio: 16 / 9, backgroundColor: colors.chip, overflow: 'hidden' },
    words: { flex: 1, gap: 2 },
    label: { color: colors.muted, fontSize: 10, fontWeight: '600', letterSpacing: 1 },
    headline: { color: colors.text, fontSize: 14, fontWeight: '500' },
  });
}

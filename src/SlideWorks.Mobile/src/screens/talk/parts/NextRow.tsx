import { StyleSheet, Text, View } from 'react-native';
import { useLayoutSize } from '../../../layout/useLayoutSize';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NextRowProps } from './props';

// The next row: the thumbnail of what Next shows, then NEXT over "slide N · headline", or the end of the deck.
export function NextRow({ picture, headline, last }: NextRowProps) {
  const styles = stylesFor(useTheme());
  const { short, unfolded } = useLayoutSize();
  return (
    <View testID={talkTestIds.nextRow} style={styles.row}>
      <View style={short && !unfolded ? styles.pictureSmall : styles.picture}>
        {last ? null : picture}
      </View>
      <View style={styles.words}>
        <Text style={styles.label}>NEXT</Text>
        <Text testID={talkTestIds.nextHeadline} numberOfLines={1} style={styles.headline}>
          {last ? 'End of the deck' : (headline ?? '')}
        </Text>
      </View>
    </View>
  );
}

function stylesFor({ colors, space, type }: Theme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    picture: { width: 96, aspectRatio: 16 / 9 },
    pictureSmall: { width: 64, aspectRatio: 16 / 9 },
    words: { flex: 1, gap: 2 },
    label: { ...type.label, color: colors.muted },
    headline: { ...type.body, color: colors.text, fontWeight: '600' },
  });
}

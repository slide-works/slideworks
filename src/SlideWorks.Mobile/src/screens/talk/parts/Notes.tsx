import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SectionLabel } from '../../../ui';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NotesProps } from './props';

// The current slide's notes in a raised card that fills the room left, scrolling on their own. Scrolling never moves
// the slide.
export function Notes({ notes }: NotesProps) {
  const styles = stylesFor(useTheme());
  return (
    <View style={styles.card}>
      <ScrollView
        testID={talkTestIds.notes}
        nestedScrollEnabled
        contentContainerStyle={styles.body}
      >
        <SectionLabel>NOTES</SectionLabel>
        <Text style={notes ? styles.text : styles.empty}>
          {notes || 'No notes for this slide.'}
        </Text>
      </ScrollView>
    </View>
  );
}

function stylesFor({ colors, space, radius, type }: Theme) {
  return StyleSheet.create({
    card: {
      flex: 1,
      minHeight: 96,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.raised,
      overflow: 'hidden',
    },
    body: { gap: space.xs, padding: space.md },
    text: { ...type.body, color: colors.text },
    empty: { ...type.body, color: colors.muted },
  });
}

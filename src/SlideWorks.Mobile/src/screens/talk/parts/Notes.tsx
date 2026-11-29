import { ScrollView, StyleSheet, Text } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NotesProps } from './props';

// The current slide's notes, scrolling on their own. Scrolling never moves the slide.
export function Notes({ notes }: NotesProps) {
  const styles = stylesFor(useTheme());
  return (
    <ScrollView testID={talkTestIds.notes} nestedScrollEnabled style={styles.box}>
      <Text style={styles.label}>NOTES</Text>
      <Text style={notes ? styles.text : styles.empty}>{notes || 'No notes for this slide.'}</Text>
    </ScrollView>
  );
}

function stylesFor({ colors, space }: Theme) {
  return StyleSheet.create({
    box: {
      maxHeight: 240,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      padding: space.md,
    },
    label: { color: colors.muted, fontSize: 10, fontWeight: '600', letterSpacing: 1 },
    text: { color: colors.text, fontSize: 15, lineHeight: 22 },
    empty: { color: colors.muted, fontSize: 15 },
  });
}

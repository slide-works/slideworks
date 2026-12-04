import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLayoutSize } from '../../../layout/useLayoutSize';
import { SectionLabel, Sheet } from '../../../ui';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NotesProps } from './props';

// The current slide's notes in a raised card that fills the room left, scrolling on their own. Scrolling never moves
// the slide. On a short phone or cover (D7) the card is three lines with a "more" button that opens all of them.
export function Notes({ notes }: NotesProps) {
  const styles = stylesFor(useTheme());
  const { short, unfolded } = useLayoutSize();
  const [open, setOpen] = useState(false);
  if (short && !unfolded) {
    return (
      <View style={styles.compact}>
        <SectionLabel>NOTES</SectionLabel>
        <Text
          testID={talkTestIds.notes}
          numberOfLines={notes ? 3 : undefined}
          style={notes ? styles.text : styles.empty}
        >
          {notes || 'No notes for this slide.'}
        </Text>
        {notes ? (
          <Pressable
            testID={talkTestIds.notesMore}
            accessibilityRole="button"
            onPress={() => setOpen(true)}
            style={styles.more}
          >
            <Text style={styles.moreText}>more</Text>
          </Pressable>
        ) : null}
        <Sheet
          testID={talkTestIds.notesSheet}
          open={open}
          onClose={() => setOpen(false)}
          title="Notes"
        >
          <ScrollView>
            <Text style={styles.text}>{notes}</Text>
          </ScrollView>
        </Sheet>
      </View>
    );
  }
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
    compact: {
      gap: space.xs,
      padding: space.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.raised,
    },
    more: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    moreText: { ...type.body, color: colors.accent, fontWeight: '600' },
    body: { gap: space.xs, padding: space.md },
    text: { ...type.body, color: colors.text },
    empty: { ...type.body, color: colors.muted },
  });
}

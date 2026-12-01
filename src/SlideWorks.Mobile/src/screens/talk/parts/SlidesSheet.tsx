import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme';
import { Sheet } from '../../../ui';
import { talkTestIds } from '../testIds';
import type { SlidesSheetProps } from './props';

// Every slide of the deck as a row, the current one highlighted. A tap jumps to that slide's step 0 and the
// composition closes the sheet. Deep dives are labelled. The root renders open or closed; nothing fires while disabled.
export function SlidesSheet({
  visible,
  slides,
  current,
  disabled,
  onPick,
  onClose,
}: SlidesSheetProps) {
  const { colors, space, radius, type } = useTheme();
  return (
    <Sheet testID={talkTestIds.slidesSheet} open={visible} onClose={onClose} title="Slides">
      {slides.map((slide) => {
        const isCurrent = slide.number === current;
        return (
          <Pressable
            key={slide.number}
            testID={talkTestIds.slidesSheetRow(slide.number)}
            accessibilityRole="button"
            accessibilityLabel={`Jump to slide ${slide.number}: ${slide.headline}`}
            accessibilityState={{ selected: isCurrent, disabled }}
            disabled={disabled}
            onPress={() => onPick({ slide: slide.number, step: 0 })}
            style={[
              styles.row,
              { gap: space.sm, padding: space.sm, borderRadius: radius.md },
              isCurrent && { backgroundColor: colors.surface },
              disabled && styles.disabled,
            ]}
          >
            <Text style={[type.small, styles.number, { color: colors.muted }]}>{slide.number}</Text>
            <View style={styles.name}>
              <Text numberOfLines={2} style={[type.body, { color: colors.text }]}>
                {slide.headline}
              </Text>
              {slide.deepDive && (
                <Text style={[type.label, { color: colors.muted }]}>Deep dive</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  number: { width: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  name: { flex: 1 },
  disabled: { opacity: 0.5 },
});

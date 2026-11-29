import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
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
  const { colors } = useTheme();
  const done = useRef<ComponentRef<typeof Pressable>>(null);
  // Opening the sheet moves screen-reader focus to Done, so a swipe doesn't stay on the screen behind it.
  useEffect(() => {
    if (visible && done.current) AccessibilityInfo.sendAccessibilityEvent(done.current, 'focus');
  }, [visible]);
  return (
    <View
      testID={talkTestIds.slidesSheet}
      pointerEvents={visible ? 'auto' : 'none'}
      style={visible ? [styles.open, { backgroundColor: colors.background }] : styles.closed}
    >
      {visible && (
        <>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Slides</Text>
            <Pressable
              ref={done}
              testID={talkTestIds.slidesSheetDone}
              accessibilityRole="button"
              accessibilityLabel="Close slides"
              onPress={onClose}
            >
              <Text style={{ color: colors.accent }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView>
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
                    isCurrent && { backgroundColor: colors.surface },
                    disabled && styles.disabled,
                  ]}
                >
                  <Text style={[styles.number, { color: colors.muted }]}>{slide.number}</Text>
                  <View style={styles.name}>
                    <Text numberOfLines={2} style={{ color: colors.text }}>
                      {slide.headline}
                    </Text>
                    {slide.deepDive && (
                      <Text style={[styles.deepDive, { color: colors.muted }]}>Deep dive</Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  open: { ...StyleSheet.absoluteFill, paddingTop: space.xl },
  closed: { height: 0, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
  },
  title: { fontSize: 16, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  number: { width: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  name: { flex: 1 },
  deepDive: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  disabled: { opacity: 0.5 },
});

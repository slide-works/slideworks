import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export type SheetProps = {
  open: boolean;
  /** Fires on a backdrop tap and on Android back. */
  onClose: () => void;
  title?: string;
  /** Drawn right of the title, such as a Live pill. */
  accessory?: ReactNode;
  children?: ReactNode;
  /** Always rendered, open or closed; open, the backdrop is `${testID}-backdrop` and the title `${testID}-title`. */
  testID: string;
};

// A bottom sheet over the screen: a dimmed backdrop, a rounded raised panel with a grabber, an optional title row
// and scrollable content, at most 85% of the screen high so the slide stays visible above it.
export function Sheet({ open, onClose, title, accessory, children, testID }: SheetProps) {
  const { colors, space, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View testID={testID}>
      {open && (
        <Modal transparent visible animationType="fade" onRequestClose={onClose}>
          <View style={{ flex: 1, justifyContent: 'flex-end' }}>
            <Pressable
              testID={`${testID}-backdrop`}
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: colors.scrim,
              }}
            />
            <View
              style={{
                maxHeight: '85%',
                backgroundColor: colors.raised,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                paddingTop: space.xs,
                paddingHorizontal: space.md,
                paddingBottom: insets.bottom + space.md,
                gap: space.sm,
              }}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: 36,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: colors.border,
                }}
              />
              {title !== undefined && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                  <Text
                    testID={`${testID}-title`}
                    style={[type.heading, { flex: 1, color: colors.text }]}
                  >
                    {title}
                  </Text>
                  {accessory}
                </View>
              )}
              <ScrollView contentContainerStyle={{ gap: space.sm }}>{children}</ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

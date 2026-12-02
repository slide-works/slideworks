import type { ReactElement, ReactNode } from 'react';
import { ScrollView, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export type ScreenProps = {
  children?: ReactNode;
  /** Safe-area edges to pad; default top and bottom. */
  edges?: readonly Edge[];
  /** Scroll the content; default false. */
  scroll?: boolean;
  /** Pull to refresh, only with scroll. */
  refreshControl?: ReactElement<RefreshControlProps>;
  testID?: string;
};

// The safe-area root of a screen: night background, content kept clear of the status bar and navigation bar, and
// a horizontal gutter of space.md.
export function Screen({
  children,
  edges = ['top', 'bottom'],
  scroll = false,
  refreshControl,
  testID,
}: ScreenProps) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: (edges.includes('left') ? insets.left : 0) + space.md,
    paddingRight: (edges.includes('right') ? insets.right : 0) + space.md,
  };
  if (scroll) {
    return (
      <ScrollView
        testID={testID}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={[{ flexGrow: 1, gap: space.sm }, pad]}
        refreshControl={refreshControl}
      >
        {children}
      </ScrollView>
    );
  }
  return (
    <View
      testID={testID}
      style={[{ flex: 1, gap: space.sm, backgroundColor: colors.background }, pad]}
    >
      {children}
    </View>
  );
}

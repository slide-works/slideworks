import type { ReactElement, ReactNode } from 'react';
import { ScrollView, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { COLUMN_MAX_WIDTH } from '@slideworks/core/layout/foldLayout';
import { useLayoutSize } from '../layout/useLayoutSize';
import { useTheme } from '../theme';

export type ScreenProps = {
  children?: ReactNode;
  /** Safe-area edges to pad, top and bottom only; the left and right insets are always padded. Default both. */
  edges?: readonly Edge[];
  /** Scroll the content; default false. */
  scroll?: boolean;
  /** Pull to refresh, only with scroll. */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** On an unfolded screen, centre the content in a column at most COLUMN_MAX_WIDTH wide; phones are unchanged. */
  column?: boolean;
  testID?: string;
};

// The safe-area root of a screen: night background, content kept clear of the status bar and navigation bar, and
// a horizontal gutter of space.md on top of the left and right insets (the Duo's status column sits on the right).
export function Screen({
  children,
  edges = ['top', 'bottom'],
  scroll = false,
  refreshControl,
  column = false,
  testID,
}: ScreenProps) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const { unfolded } = useLayoutSize();
  const pad = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: insets.left + space.md,
    paddingRight: insets.right + space.md,
  };
  // One wrapper in every state (D17): a fold or a change of `column` only restyles it, so the content never remounts.
  const inColumn = column && unfolded;
  const body = (
    <View
      testID={inColumn ? `${testID}-column` : undefined}
      style={[
        { flex: 1, gap: space.sm, width: '100%' },
        inColumn && { maxWidth: COLUMN_MAX_WIDTH, alignSelf: 'center' },
      ]}
    >
      {children}
    </View>
  );
  if (scroll) {
    return (
      <ScrollView
        testID={testID}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={[{ flexGrow: 1, gap: space.sm }, pad]}
        refreshControl={refreshControl}
      >
        {body}
      </ScrollView>
    );
  }
  return (
    <View
      testID={testID}
      style={[{ flex: 1, gap: space.sm, backgroundColor: colors.background }, pad]}
    >
      {body}
    </View>
  );
}

import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme, type Theme } from '../../../theme';

export type Arrangement = 'phone' | 'side' | 'stack';

export type PresenterViewProps = {
  /**
   * phone: one column, the phone layout as built. side: the presenter view held wide, the controls to the right of the
   * slide. stack: the presenter view held upright, the slide across the top.
   */
  arrangement: Arrangement;
  status: ReactNode;
  banners: ReactNode;
  slide: ReactNode;
  next: ReactNode;
  notes: ReactNode;
  ticker: ReactNode;
  nav: ReactNode;
  actions: ReactNode;
};

// The arrangement of the speaker screen (D3) and nothing else: it places the parts the speaker screen built. The tree is
// the same in all three arrangements, so folding, rotating or picking a layout swaps styles and never remounts a part
// (D8). Top: status and banners. Body: the scrolling slide, next and notes, then the ticker and controls.
//   phone: everything in one column; the ticker and controls under the scroll.
//   side:  the scroll on the left, the ticker and controls on the right.
//   stack: the slide across the top, next and notes side by side, the ticker and controls side by side under them.
export function PresenterView(props: PresenterViewProps) {
  const styles = stylesFor(useTheme());
  const { arrangement, status, banners, slide, next, notes, ticker, nav, actions } = props;
  const side = arrangement === 'side';
  const stack = arrangement === 'stack';
  const pick = <T extends ViewStyle>(on: boolean, style: T) => (on ? style : undefined);
  return (
    <>
      <View style={styles.stack}>
        {status}
        {banners}
      </View>
      <View style={[styles.body, pick(side, styles.row)]}>
        <ScrollView
          style={[styles.fill, pick(side, styles.left)]}
          contentContainerStyle={styles.stack}
        >
          {slide}
          <View style={[styles.stack, pick(stack, styles.row)]}>
            <View style={[styles.stack, pick(stack, styles.half)]}>{next}</View>
            <View style={[styles.stack, pick(stack, styles.half)]}>{notes}</View>
          </View>
        </ScrollView>
        <View style={[styles.stack, pick(side, styles.right), pick(stack, styles.row)]}>
          <View style={[styles.stack, pick(stack, styles.half)]}>{ticker}</View>
          <View style={[styles.stack, pick(stack, styles.half)]}>
            {nav}
            {actions}
          </View>
        </View>
      </View>
    </>
  );
}

function stylesFor({ space }: Theme) {
  return StyleSheet.create({
    body: { flex: 1, gap: space.sm },
    row: { flexDirection: 'row', gap: space.md },
    left: { flex: 3 },
    right: { flex: 2, justifyContent: 'space-between' },
    stack: { gap: space.sm },
    fill: { flex: 1 },
    half: { flex: 1 },
  });
}

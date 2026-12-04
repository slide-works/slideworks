import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';

export type PresenterViewProps = {
  /** Held wide: side by side. Otherwise stacked, with the slide across the top. */
  wide: boolean;
  status: ReactNode;
  banners: ReactNode;
  slide: ReactNode;
  next: ReactNode;
  notes: ReactNode;
  ticker: ReactNode;
  nav: ReactNode;
  actions: ReactNode;
};

// The arrangement of the presenter view (D3) and nothing else: it places the parts the speaker screen built.
// Wide: the slide, next and notes on the left; status, ticker, Back/Next and actions on the right.
// Upright: status, then the slide across the top, then next and notes on the left and ticker and controls on the right.
export function PresenterView(props: PresenterViewProps) {
  const styles = stylesFor(useTheme());
  const { status, banners, slide, next, notes, ticker, nav, actions } = props;
  const controls = (
    <>
      {nav}
      {actions}
    </>
  );
  if (props.wide) {
    return (
      <View style={styles.row}>
        <ScrollView style={styles.left} contentContainerStyle={styles.stack}>
          {slide}
          {next}
          {notes}
        </ScrollView>
        <View style={styles.right}>
          <View style={styles.stack}>
            {status}
            {banners}
            {ticker}
          </View>
          <View style={styles.stack}>{controls}</View>
        </View>
      </View>
    );
  }
  return (
    <>
      {status}
      {banners}
      <ScrollView style={styles.fill} contentContainerStyle={styles.upright}>
        {slide}
        <View style={styles.lower}>
          <View style={[styles.stack, styles.half]}>
            {next}
            {notes}
          </View>
          <View style={[styles.right, styles.half]}>
            <View style={styles.stack}>{ticker}</View>
            <View style={styles.stack}>{controls}</View>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

function stylesFor({ space }: Theme) {
  return StyleSheet.create({
    row: { flex: 1, flexDirection: 'row', gap: space.md },
    left: { flex: 3 },
    right: { flex: 2, justifyContent: 'space-between', gap: space.sm },
    stack: { gap: space.sm },
    fill: { flex: 1 },
    upright: { flexGrow: 1, gap: space.sm },
    lower: { flex: 1, flexDirection: 'row', gap: space.md },
    half: { flex: 1 },
  });
}

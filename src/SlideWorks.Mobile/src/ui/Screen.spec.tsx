import { fireEvent, render, screen } from '@testing-library/react-native';
import { useRef, useState, type ReactElement } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLUMN_MAX_WIDTH } from '@slideworks/core/layout/foldLayout';
import { DEVICE_SIZES } from '../test-support/deviceSizes';
import { PHONE_METRICS, renderScreen } from '../test-support/renderScreen';
import { Screen } from './Screen';

// A child with state of its own and a mount counter: a remount resets the state and counts again.
const mounts = { count: 0 };
function Probe() {
  const [taps, setTaps] = useState(0);
  const counted = useRef(false);
  if (!counted.current) {
    counted.current = true;
    mounts.count += 1;
  }
  return (
    <Pressable testID="probe" onPress={() => setTaps(taps + 1)}>
      <Text testID="taps">{taps}</Text>
    </Pressable>
  );
}

// A screen whose column prop flips on a press, the way Home's does when the Duo turns upright.
function FlippingScreen() {
  const [column, setColumn] = useState(false);
  return (
    <Screen column={column} testID="s">
      <Pressable testID="flip" onPress={() => setColumn(!column)} />
      <Probe />
    </Screen>
  );
}

const onPhone = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={PHONE_METRICS}>{ui}</SafeAreaProvider>);

describe('Screen', () => {
  it('Screen_WhenDefaultEdges_ShouldPadTopAndBottomInsets', async () => {
    await onPhone(
      <Screen testID="s">
        <Text testID="child">x</Text>
      </Screen>,
    );
    expect(screen.getByTestId('s')).toHaveStyle({
      paddingTop: PHONE_METRICS.insets.top,
      paddingBottom: PHONE_METRICS.insets.bottom,
    });
    expect(screen.getByTestId('child')).toBeOnTheScreen();
  });

  it('Screen_WhenOnlyBottomEdge_ShouldNotPadTheTop', async () => {
    await onPhone(<Screen edges={['bottom']} testID="s" />);
    expect(screen.getByTestId('s')).toHaveStyle({
      paddingTop: 0,
      paddingBottom: PHONE_METRICS.insets.bottom,
    });
  });

  it('Screen_WhenScroll_ShouldMountWithRefreshControl', async () => {
    await onPhone(
      <Screen scroll refreshControl={<RefreshControl refreshing={false} />} testID="s">
        <Text testID="child">x</Text>
      </Screen>,
    );
    expect(screen.getByTestId('child')).toBeOnTheScreen();
  });

  it('Screen_WhenDuoOpen_ShouldPadTheRightInset', async () => {
    await renderScreen(<Screen testID="s" />, { device: 'duoOpen' });
    const { right } = DEVICE_SIZES.duoOpen.insets;
    expect(right).toBeGreaterThan(0);
    const style = StyleSheet.flatten(screen.getByTestId('s').props.style);
    expect(style.paddingRight - style.paddingLeft).toBe(right);
  });

  it('Screen_WhenColumnOnUnfolded_ShouldCentreAtMost440', async () => {
    await renderScreen(
      <Screen column testID="s">
        <Text testID="child">x</Text>
      </Screen>,
      { device: 'foldUpright' },
    );
    const column = screen.getByTestId('s-column');
    expect(column).toHaveStyle({ maxWidth: COLUMN_MAX_WIDTH, alignSelf: 'center' });
    expect(COLUMN_MAX_WIDTH).toBe(440);
    expect(screen.getByTestId('child')).toBeOnTheScreen();
  });

  it('Screen_WhenColumnOnPhone_ShouldRenderAsBuilt', async () => {
    await renderScreen(
      <Screen column testID="s">
        <Text testID="child">x</Text>
      </Screen>,
    );
    expect(screen.queryByTestId('s-column')).toBeNull();
    expect(screen.getByTestId('child')).toBeOnTheScreen();
  });

  it('Screen_WhenColumnScrollOnUnfolded_ShouldPutTheColumnInTheScroll', async () => {
    await renderScreen(
      <Screen column scroll testID="s">
        <Text testID="child">x</Text>
      </Screen>,
      { device: 'duoOpen' },
    );
    expect(screen.getByTestId('s-column')).toBeOnTheScreen();
  });

  it('Screen_WhenFoldedAndUnfolded_ShouldKeepChildrenMounted', async () => {
    mounts.count = 0;
    const { rerenderAt } = await renderScreen(
      <Screen column testID="s">
        <Probe />
      </Screen>,
      { device: 'foldCover' },
    );
    await fireEvent.press(screen.getByTestId('probe'));
    expect(screen.getByTestId('taps')).toHaveTextContent('1');

    await rerenderAt('foldUpright');
    expect(screen.getByTestId('s-column')).toBeOnTheScreen();
    expect(screen.getByTestId('taps')).toHaveTextContent('1');

    await rerenderAt('foldCover');
    expect(screen.queryByTestId('s-column')).toBeNull();
    expect(screen.getByTestId('taps')).toHaveTextContent('1');
    expect(mounts.count).toBe(1);
  });

  it('Screen_WhenDuoTurnsUprightWithTheColumnPropFlipped_ShouldKeepChildrenMounted', async () => {
    mounts.count = 0;
    const { rerenderAt } = await renderScreen(<FlippingScreen />, { device: 'duoOpen' });
    await fireEvent.press(screen.getByTestId('probe'));

    await fireEvent.press(screen.getByTestId('flip'));
    await rerenderAt('duoUpright');
    expect(screen.getByTestId('s-column')).toBeOnTheScreen();
    expect(screen.getByTestId('taps')).toHaveTextContent('1');
    expect(mounts.count).toBe(1);
  });

  it('Screen_WhenColumnPropChanges_ShouldKeepChildrenMounted', async () => {
    mounts.count = 0;
    await renderScreen(<FlippingScreen />, { device: 'foldUpright' });
    await fireEvent.press(screen.getByTestId('probe'));
    expect(screen.queryByTestId('s-column')).toBeNull();

    await fireEvent.press(screen.getByTestId('flip'));
    expect(screen.getByTestId('s-column')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('flip'));
    expect(screen.queryByTestId('s-column')).toBeNull();
    expect(screen.getByTestId('taps')).toHaveTextContent('1');
    expect(mounts.count).toBe(1);
  });
});

import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { RefreshControl, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLUMN_MAX_WIDTH } from '@slideworks/core/layout/foldLayout';
import { DEVICE_SIZES } from '../test-support/deviceSizes';
import { PHONE_METRICS, renderScreen } from '../test-support/renderScreen';
import { Screen } from './Screen';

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
});

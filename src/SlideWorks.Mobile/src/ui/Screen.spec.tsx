import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { RefreshControl, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PHONE_METRICS } from '../test-support/renderScreen';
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
});

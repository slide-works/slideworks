import { screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { AppListenSheet } from './AppListenSheet';

// Mounts only: the stub draws nothing yet. The task that draws it replaces this spec.
describe('AppListenSheet', () => {
  it('mounts under a listen controller', async () => {
    await renderScreen(
      <FakeAppListenProvider value={fakeAppListen()}>
        <View testID="host">
          <AppListenSheet />
        </View>
      </FakeAppListenProvider>,
    );
    expect(screen.getByTestId('host')).toBeOnTheScreen();
  });
});

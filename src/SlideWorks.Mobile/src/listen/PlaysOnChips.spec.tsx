import { fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { PlaysOnChips } from './PlaysOnChips';
import { playsOnTestIds } from './playsOnTestIds';
import { listenTestIds } from './testIds';
import type { AppListen } from './types';

const BUDS = { id: 'bt-1', kind: 'headphones', name: 'Pixel Buds' } as const;
const WIRED = { id: 'wired-2', kind: 'headphones', name: 'Wired headset' } as const;

async function mount(platform: 'android' | 'ios', overrides: Partial<AppListen> = {}) {
  jest.replaceProperty(Platform, 'OS', platform);
  const listen = fakeAppListen(overrides);
  await renderScreen(
    <FakeAppListenProvider value={listen}>
      <PlaysOnChips />
    </FakeAppListenProvider>,
  );
  return listen;
}

describe('PlaysOnChips', () => {
  afterEach(() => jest.restoreAllMocks());

  it('PlaysOnChips_WhenAndroidHeadsetsConnected_ShouldListEachByName', async () => {
    const listen = await mount('android', {
      outputs: [BUDS, WIRED, { id: 'spk', kind: 'loudspeaker', name: 'Phone speaker' }],
    });
    expect(screen.getByText('Plays on')).toBeOnTheScreen();
    expect(screen.getByText('✓ Automatic')).toBeOnTheScreen();
    expect(screen.getByText('Pixel Buds')).toBeOnTheScreen();
    expect(screen.getByText('Wired headset')).toBeOnTheScreen();
    expect(screen.getByText('Loudspeaker')).toBeOnTheScreen();
    expect(screen.getByText('Earpiece')).toBeOnTheScreen();
    expect(screen.queryByText('Other device…')).not.toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(playsOnTestIds.chip('headphones-wired-2')));
    expect(listen.calls).toEqual([
      {
        method: 'choose',
        args: [{ playsOn: { kind: 'headphones', id: 'wired-2', name: 'Wired headset' } }],
      },
    ]);
  });

  it('PlaysOnChips_WhenIos_ShouldOfferCurrentHeadphonesAndOtherDevice', async () => {
    await mount('ios', {
      outputs: [BUDS],
      playsOn: { kind: 'headphones', id: 'bt-1', name: 'Pixel Buds' },
    });
    expect(screen.getByText('✓ Pixel Buds')).toBeOnTheScreen();
    expect(screen.getByText('Other device…')).toBeOnTheScreen();
    expect(
      screen.getByText('Pick Bluetooth or AirPlay headphones in the iOS list.'),
    ).toBeOnTheScreen();
  });

  it('PlaysOnChips_WhenOtherDeviceTapped_ShouldShowRoutePicker', async () => {
    const listen = await mount('ios');
    fireEvent.press(screen.getByTestId(playsOnTestIds.otherDevice));
    expect(listen.calls).toEqual([{ method: 'showRoutePicker', args: [] }]);
  });

  it('PlaysOnChips_WhenDeviceRefused_ShouldSayIosCantSwitch', async () => {
    await mount('ios', { playsOnRefused: 'unavailable' });
    expect(screen.getByTestId(playsOnTestIds.refused)).toHaveTextContent(
      "iOS can't switch to that device from here. Use Other device….",
    );
  });

  it('PlaysOnChips_WhenNothingRefused_ShouldNotShowRefusal', async () => {
    await mount('ios');
    expect(screen.queryByTestId(playsOnTestIds.refused)).not.toBeOnTheScreen();
  });

  it('PlaysOnChips_WhenIosLoudspeakerWithHeadphonesNeedsPermission_ShouldShowExplainer', async () => {
    await mount('ios', {
      outputs: [BUDS],
      pendingOutput: { kind: 'loudspeaker' },
      earpiece: 'undetermined',
    });
    expect(screen.getByTestId(listenTestIds.earpieceExplainer)).toBeOnTheScreen();
    expect(screen.getByTestId(playsOnTestIds.explainerText)).toBeOnTheScreen();
  });

  it('PlaysOnChips_WhenAutomaticAndEarpiece_ShouldShowTheirHints', async () => {
    await mount('android');
    expect(screen.getByTestId(playsOnTestIds.hint)).toHaveTextContent(
      "Automatic: headphones when they're in, and a pause when they come out.",
    );
  });
});

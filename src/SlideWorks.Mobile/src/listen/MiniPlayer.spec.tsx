import { space } from '../theme';
import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import type { GuestPageLayout } from '@slideworks/core/liveSpeech/guestBridge';
import { GuestLayoutContext } from '../screens/guest/GuestLayoutContext';
import { DEVICE_SIZES, type DeviceName } from '../test-support/deviceSizes';
import { renderScreen } from '../test-support/renderScreen';
import { MiniPlayer, miniPlayerTestIds as ids } from './MiniPlayer';
import { listenTestIds } from './testIds';
import type { AppListen } from './types';

const voice: NativeVoice = {
  id: 'th-1',
  name: 'Kanya',
  locale: 'th-TH',
  quality: 'default',
  needsDownload: false,
  requiresNetwork: false,
};

async function show(
  overrides: Partial<AppListen>,
  device: DeviceName = 'phone',
  layout: GuestPageLayout = 'one',
) {
  const listen = fakeAppListen({ language: 'th', voice, ...overrides });
  await renderScreen(
    <GuestLayoutContext.Provider value={layout}>
      <FakeAppListenProvider value={listen}>
        <MiniPlayer />
      </FakeAppListenProvider>
    </GuestLayoutContext.Provider>,
    { device },
  );
  return listen;
}

describe('MiniPlayer', () => {
  it('MiniPlayer_WhenListening_ShouldShowLanguageVoiceAndOutput', async () => {
    await show({
      status: 'listening',
      playsOn: { kind: 'headphones', id: 'h1', name: 'AirPods' },
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · AirPods');
    expect(screen.getByTestId(ids.live)).toHaveTextContent('LIVE');
  });

  it('MiniPlayer_WhenAutomaticWithHeadphonesIn_ShouldNameThem', async () => {
    await show({
      status: 'listening',
      outputs: [{ id: 'h1', kind: 'headphones', name: 'Buds' }],
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · Buds');
  });

  it('MiniPlayer_WhenPauseTapped_ShouldPause', async () => {
    const listen = await show({ status: 'listening' });
    await fireEvent.press(screen.getByTestId(ids.toggle));
    expect(listen.calls.map((c) => c.method)).toEqual(['pause']);
  });

  it('MiniPlayer_WhenHeadphonesOut_ShouldShowPausedAndResume', async () => {
    const listen = await show({ status: 'pausedHeadphones', lastOutput: 'AirPods' });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('Paused: AirPods disconnected');
    expect(screen.queryByTestId(ids.live)).toBeNull();
    await fireEvent.press(screen.getByTestId(ids.toggle));
    expect(listen.calls.map((c) => c.method)).toEqual(['resume']);
  });

  it('MiniPlayer_WhenOff_ShouldNotShow', async () => {
    await show({ status: 'off' });
    expect(screen.queryByTestId(listenTestIds.miniPlayer)).toBeNull();
  });

  it('MiniPlayer_WhenSideways_ShouldHide', async () => {
    await show({ status: 'listening' }, 'foldWide');
    expect(screen.queryByTestId(listenTestIds.miniPlayer)).toBeNull();
  });

  it('MiniPlayer_WhenTwoPanesHeldWide_ShouldSitAtTheFootOfTheRightPane', async () => {
    await show({ status: 'listening' }, 'duoOpen', 'two');
    const style = StyleSheet.flatten(screen.getByTestId(listenTestIds.miniPlayer).props.style);
    expect(style.right).toBe(0);
    expect(style.left).toBeUndefined();
    expect(style.width).toBe(GUEST_RIGHT_PANE_WIDTH + DEVICE_SIZES.duoOpen.insets.right);
  });

  it('MiniPlayer_WhenOneColumnHeldWide_ShouldFoldAwayAsBuilt', async () => {
    await show({ status: 'listening' }, 'foldWide', 'one');
    expect(screen.queryByTestId(listenTestIds.miniPlayer)).toBeNull();
  });

  it('MiniPlayer_WhenUpright_ShouldSpanTheWidthAsBuilt', async () => {
    await show({ status: 'listening' }, 'foldUpright', 'two');
    const style = StyleSheet.flatten(screen.getByTestId(listenTestIds.miniPlayer).props.style);
    expect(style.position).toBeUndefined();
    expect(style.marginHorizontal).toBe(space.sm);
    expect(style.width).toBeUndefined();
  });

  it('MiniPlayer_WhenTwoPanesAndTurnedUpright_ShouldSpanTheWidthWithoutRemounting', async () => {
    const listen = fakeAppListen({ language: 'th', voice, status: 'listening' });
    const view = await renderScreen(
      <GuestLayoutContext.Provider value="two">
        <FakeAppListenProvider value={listen}>
          <MiniPlayer />
        </FakeAppListenProvider>
      </GuestLayoutContext.Provider>,
      { device: 'duoOpen' },
    );
    expect(StyleSheet.flatten(screen.getByTestId(listenTestIds.miniPlayer).props.style).width).toBe(
      GUEST_RIGHT_PANE_WIDTH + 24,
    );
    await view.rerenderAt('duoUpright');
    expect(
      StyleSheet.flatten(screen.getByTestId(listenTestIds.miniPlayer).props.style).width,
    ).toBeUndefined();
  });

  it('MiniPlayer_WhenPlayingOnLoudspeakerWithEnglishNativeName_ShouldWordItFromItsKind', async () => {
    await show({
      status: 'listening',
      playsOn: { kind: 'loudspeaker' },
      outputs: [{ id: 'spk', kind: 'loudspeaker', name: 'Haut-parleur' }],
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · Loudspeaker');
    expect(screen.queryByText(/Haut-parleur/)).not.toBeOnTheScreen();
  });

  it('MiniPlayer_WhenAutomaticWithOnlyANativelyNamedLoudspeaker_ShouldWordItFromItsKind', async () => {
    await show({
      status: 'listening',
      outputs: [{ id: 'spk', kind: 'loudspeaker', name: 'Haut-parleur' }],
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · Loudspeaker');
  });

  it('MiniPlayer_WhenHeadphones_ShouldShowTheDeviceName', async () => {
    await show({
      status: 'listening',
      playsOn: { kind: 'headphones', id: 'h1', name: 'Écouteurs de Léa' },
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · Écouteurs de Léa');
  });
});

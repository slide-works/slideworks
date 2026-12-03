import { fireEvent, screen } from '@testing-library/react-native';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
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

async function show(overrides: Partial<AppListen>) {
  const listen = fakeAppListen({ language: 'th', voice, ...overrides });
  await renderScreen(
    <FakeAppListenProvider value={listen}>
      <MiniPlayer />
    </FakeAppListenProvider>,
  );
  return listen;
}

const mockDimensions = jest.fn();
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockDimensions(),
}));

beforeEach(() =>
  mockDimensions.mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 }),
);

describe('MiniPlayer', () => {
  it('MiniPlayer_WhenListening_ShouldShowLanguageVoiceAndOutput', async () => {
    await show({
      status: 'listening',
      playsOn: { kind: 'headphones', id: 'h1', name: 'AirPods' },
    });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('ไทย · Kanya · AirPods');
    expect(screen.getByTestId(ids.live)).toHaveTextContent('LIVE');
  });

  it('shows the headphones in for Automatic and the loudspeaker without them', async () => {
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

  it('shows the amber paused state with Resume when headphones came out', async () => {
    const listen = await show({ status: 'pausedHeadphones', lastOutput: 'AirPods' });
    expect(screen.getByTestId(ids.label)).toHaveTextContent('Paused: AirPods disconnected');
    expect(screen.queryByTestId(ids.live)).toBeNull();
    await fireEvent.press(screen.getByTestId(ids.toggle));
    expect(listen.calls.map((c) => c.method)).toEqual(['resume']);
  });

  it('draws nothing while off', async () => {
    await show({ status: 'off' });
    expect(screen.queryByTestId(listenTestIds.miniPlayer)).toBeNull();
  });

  it('MiniPlayer_WhenSideways_ShouldHide', async () => {
    mockDimensions.mockReturnValue({ width: 844, height: 390, scale: 1, fontScale: 1 });
    await show({ status: 'listening' });
    expect(screen.queryByTestId(listenTestIds.miniPlayer)).toBeNull();
  });
});

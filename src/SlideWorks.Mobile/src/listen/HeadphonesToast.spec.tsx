import { fireEvent, screen } from '@testing-library/react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { HeadphonesToast, headphonesToastTestIds as ids } from './HeadphonesToast';
import { listenTestIds } from './testIds';
import type { AppListen } from './types';

const left = [
  { id: 'l', kind: 'loudspeaker', name: 'Loudspeaker' },
  { id: 'e', kind: 'earpiece', name: 'Earpiece' },
] as const;

async function show(overrides: Partial<AppListen>) {
  const listen = fakeAppListen({
    status: 'pausedHeadphones',
    lastOutput: 'AirPods',
    outputs: [...left],
    ...overrides,
  });
  await renderScreen(
    <FakeAppListenProvider value={listen}>
      <HeadphonesToast />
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

describe('HeadphonesToast', () => {
  it('HeadphonesToast_WhenHeadphonesOut_ShouldOfferLoudspeakerAndEarpiece', async () => {
    await show({});
    expect(screen.getByTestId(ids.message)).toHaveTextContent('Paused: AirPods disconnected.');
    expect(screen.getByTestId(ids.loudspeaker)).toHaveTextContent('Loudspeaker');
    expect(screen.getByTestId(ids.earpiece)).toHaveTextContent('Earpiece');
  });

  it('offers only the outputs left', async () => {
    await show({ outputs: [left[0]] });
    expect(screen.getByTestId(ids.loudspeaker)).toBeOnTheScreen();
    expect(screen.queryByTestId(ids.earpiece)).toBeNull();
  });

  it('HeadphonesToast_WhenLoudspeakerTapped_ShouldChooseItAndResume', async () => {
    const listen = await show({});
    await fireEvent.press(screen.getByTestId(ids.loudspeaker));
    expect(listen.calls).toEqual([
      { method: 'choose', args: [{ playsOn: { kind: 'loudspeaker' } }] },
      { method: 'resume', args: [] },
    ]);
  });

  it('chooses the earpiece when it is tapped', async () => {
    const listen = await show({});
    await fireEvent.press(screen.getByTestId(ids.earpiece));
    expect(listen.calls[0]).toEqual({
      method: 'choose',
      args: [{ playsOn: { kind: 'earpiece' } }],
    });
  });

  it('is not shown while listening or sideways', async () => {
    await show({ status: 'listening' });
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });

  it('folds away sideways', async () => {
    mockDimensions.mockReturnValue({ width: 844, height: 390, scale: 1, fontScale: 1 });
    await show({});
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });
});

import { useState } from 'react';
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

  it('HeadphonesToast_WhenOnlyLoudspeakerLeft_ShouldOfferOnlyIt', async () => {
    await show({ outputs: [left[0]] });
    expect(screen.getByTestId(ids.loudspeaker)).toBeOnTheScreen();
    expect(screen.queryByTestId(ids.earpiece)).toBeNull();
  });

  it('HeadphonesToast_WhenEarpieceTapped_ShouldChooseIt', async () => {
    const listen = await show({});
    await fireEvent.press(screen.getByTestId(ids.earpiece));
    expect(listen.calls[0]).toEqual({
      method: 'choose',
      args: [{ playsOn: { kind: 'earpiece' } }],
    });
  });

  it('HeadphonesToast_WhenListening_ShouldNotShow', async () => {
    await show({ status: 'listening' });
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });

  it('HeadphonesToast_WhenSideways_ShouldHide', async () => {
    mockDimensions.mockReturnValue({ width: 844, height: 390, scale: 1, fontScale: 1 });
    await show({});
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });

  it('HeadphonesToast_WhenLoudspeakerTapped_ShouldChooseItAndResume', async () => {
    const calls = await tapWith('applied', ids.loudspeaker);
    expect(calls).toEqual(['choose:loudspeaker', 'resume']);
  });

  it('HeadphonesToast_WhenChooseLeavesOutputPending_ShouldStayPausedAndOpenSheet', async () => {
    const calls = await tapWith('pending', ids.earpiece);
    expect(calls).toEqual(['choose:earpiece', 'open']);
  });

  it('HeadphonesToast_WhenChooseIsRefused_ShouldNotResumeAndStayShown', async () => {
    const calls = await tapWith('refused', ids.loudspeaker);
    expect(calls).toEqual(['choose:loudspeaker']);
    expect(screen.getByTestId(listenTestIds.headphonesToast)).toBeOnTheScreen();
  });
});

// A controller that answers choose() like C9: 'applied' keeps the output, 'pending' keeps the old one and asks, 'refused' keeps the old one.
async function tapWith(answer: 'applied' | 'pending' | 'refused', testId: string) {
  const calls: string[] = [];
  function Host() {
    const [playsOn, setPlaysOn] = useState<AppListen['playsOn']>({ kind: 'automatic' });
    const [pending, setPending] = useState<AppListen['pendingOutput']>(null);
    const listen = fakeAppListen({
      status: 'pausedHeadphones',
      lastOutput: 'AirPods',
      outputs: [...left],
      playsOn,
      pendingOutput: pending,
      playsOnRefused: answer === 'refused' ? 'unavailable' : null,
      choose: async ({ playsOn: next }) => {
        calls.push(`choose:${next?.kind}`);
        if (next && answer === 'applied') setPlaysOn(next);
        if (next && answer === 'pending') setPending(next);
      },
      resume: () => void calls.push('resume'),
      open: () => void calls.push('open'),
    });
    return (
      <FakeAppListenProvider value={listen}>
        <HeadphonesToast />
      </FakeAppListenProvider>
    );
  }
  await renderScreen(<Host />);
  await fireEvent.press(screen.getByTestId(testId));
  return calls;
}

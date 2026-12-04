import { useState } from 'react';
import { space } from '../theme';
import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import type { GuestPageLayout } from '@slideworks/core/liveSpeech/guestBridge';
import { GuestLayoutContext } from '../screens/guest/GuestLayoutContext';
import { DEVICE_SIZES, type DeviceName } from '../test-support/deviceSizes';
import { renderScreen } from '../test-support/renderScreen';
import { HeadphonesToast, headphonesToastTestIds as ids } from './HeadphonesToast';
import { listenTestIds } from './testIds';
import type { AppListen } from './types';

const left = [
  { id: 'l', kind: 'loudspeaker', name: 'Loudspeaker' },
  { id: 'e', kind: 'earpiece', name: 'Earpiece' },
] as const;

async function show(
  overrides: Partial<AppListen>,
  device: DeviceName = 'phone',
  layout: GuestPageLayout = 'one',
) {
  const listen = fakeAppListen({
    status: 'pausedHeadphones',
    lastOutput: 'AirPods',
    outputs: [...left],
    ...overrides,
  });
  await renderScreen(
    <GuestLayoutContext.Provider value={layout}>
      <FakeAppListenProvider value={listen}>
        <HeadphonesToast />
      </FakeAppListenProvider>
    </GuestLayoutContext.Provider>,
    { device },
  );
  return listen;
}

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
    await show({}, 'foldWide');
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });

  it('HeadphonesToast_WhenTwoPanesHeldWide_ShouldSitAtTheFootOfTheRightPane', async () => {
    await show({}, 'duoOpen', 'two');
    const style = StyleSheet.flatten(screen.getByTestId(listenTestIds.headphonesToast).props.style);
    expect(style.right).toBe(0);
    expect(style.left).toBeUndefined();
    expect(style.width).toBe(GUEST_RIGHT_PANE_WIDTH + DEVICE_SIZES.duoOpen.insets.right);
  });

  it('HeadphonesToast_WhenOneColumnHeldWide_ShouldFoldAwayAsBuilt', async () => {
    await show({}, 'foldWide', 'one');
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });

  it('HeadphonesToast_WhenUpright_ShouldSpanTheWidthAsBuilt', async () => {
    await show({}, 'foldUpright', 'two');
    const style = StyleSheet.flatten(screen.getByTestId(listenTestIds.headphonesToast).props.style);
    expect(style.left).toBe(space.sm);
    expect(style.right).toBe(space.sm);
    expect(style.width).toBeUndefined();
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

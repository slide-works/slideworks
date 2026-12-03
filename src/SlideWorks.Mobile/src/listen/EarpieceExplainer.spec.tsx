import { fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { EarpieceExplainer } from './EarpieceExplainer';
import { playsOnTestIds } from './playsOnTestIds';
import type { AppListen } from './types';

async function mount(overrides: Partial<AppListen>) {
  const listen = fakeAppListen(overrides);
  await renderScreen(
    <FakeAppListenProvider value={listen}>
      <EarpieceExplainer />
    </FakeAppListenProvider>,
  );
  return listen;
}

describe('EarpieceExplainer', () => {
  afterEach(() => jest.restoreAllMocks());

  it('EarpieceExplainer_WhenPermissionUndetermined_ShouldExplainBeforeAsking', async () => {
    const listen = await mount({ pendingOutput: { kind: 'earpiece' }, earpiece: 'undetermined' });
    expect(screen.getByTestId(playsOnTestIds.explainerText)).toHaveTextContent(
      'To play through the earpiece, or the loudspeaker while headphones are in, iOS asks to use the microphone. SlideWorks never records you while you listen.',
    );
    // Nothing is asked until Continue.
    expect(listen.calls).toEqual([]);
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerContinue));
    expect(listen.calls).toEqual([{ method: 'askEarpiece', args: [] }]);
  });

  it('EarpieceExplainer_WhenGranted_ShouldApplyPendingOutput', async () => {
    // The controller applies the pending output on grant (C9), so the explainer has nothing left to show.
    const listen = await mount({ pendingOutput: null, earpiece: 'granted' });
    expect(screen.queryByTestId(playsOnTestIds.explainerText)).not.toBeOnTheScreen();
    expect(screen.queryByTestId(playsOnTestIds.explainerDenied)).not.toBeOnTheScreen();
    expect(listen.calls).toEqual([]);
  });

  it('EarpieceExplainer_WhenDenied_ShouldDropPendingOutputAndShowDeniedText', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await mount({ pendingOutput: { kind: 'earpiece' }, earpiece: 'denied' });
    expect(screen.getByTestId(playsOnTestIds.explainerDenied)).toHaveTextContent(
      "Microphone access is off, so iOS won't switch the sound here. Turn it on in Settings › SlideWorks, or take your headphones out for the loudspeaker.",
    );
    expect(screen.queryByTestId(playsOnTestIds.explainerContinue)).not.toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerOpenSettings));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('EarpieceExplainer_WhenDeniedEarlierAndNothingPending_ShouldStayQuiet', async () => {
    await mount({ pendingOutput: null, earpiece: 'denied' });
    expect(screen.queryByTestId(playsOnTestIds.explainerDenied)).not.toBeOnTheScreen();
  });

  it('EarpieceExplainer_WhenNotNow_ShouldDropPendingOutput', async () => {
    const listen = await mount({
      pendingOutput: { kind: 'earpiece' },
      earpiece: 'undetermined',
      playsOn: { kind: 'automatic' },
    });
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerNotNow));
    expect(listen.calls).toEqual([
      { method: 'choose', args: [{ playsOn: { kind: 'automatic' } }] },
    ]);
  });
});

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { act } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { fakeGuestConnection } from '../test-support/listen/FakeGuestConnection';
import { fakeLiveSpeech } from '../test-support/listen/FakeLiveSpeech';
import { renderScreen } from '../test-support/renderScreen';
import { AppListenProvider } from './AppListenProvider';
import { EarpieceExplainer } from './EarpieceExplainer';
import { createPageInbox } from './pageInbox';
import { PlaysOnChips } from './PlaysOnChips';
import { playsOnTestIds } from './playsOnTestIds';
import type { AppListen } from './types';
import { useAppListen } from './useAppListen';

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
    // The setup file may already mock it, and restoring doesn't clear calls from an earlier test.
    openSettings.mockClear();
    await mount({ pendingOutput: { kind: 'earpiece' }, earpiece: 'denied' });
    expect(screen.getByTestId(playsOnTestIds.explainerDenied)).toHaveTextContent(
      "Microphone access is off, so iOS won't switch the sound here. Turn it on in Settings › SlideWorks, or take your headphones out for the loudspeaker.",
    );
    expect(screen.queryByTestId(playsOnTestIds.explainerContinue)).not.toBeOnTheScreen();
    expect(openSettings).not.toHaveBeenCalled();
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

// The same flows through T10's real controller over FakeLiveSpeech: Continue, the answer and what the controller keeps.
// One object for every render: the provider builds a new controller (and ends the session) when kv changes.
const kv = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };

describe('EarpieceExplainer with the real controller', () => {
  // The controller as the mounted tree last rendered it. Each mount gets its own holder, and the tree is unmounted
  // after the test, so a tree left from an earlier test can't write into this one.
  let current!: { listen: AppListen };
  let unmount!: () => void;
  const grabbed = () => current.listen;

  async function mountInSession(answer: 'granted' | 'denied') {
    jest.replaceProperty(Platform, 'OS', 'ios');
    fakeLiveSpeech.__test.reset();
    const state = fakeLiveSpeech.__test.state;
    state.voices = [
      {
        id: 'th1',
        name: 'Kanya',
        locale: 'th-TH',
        quality: 'default',
        needsDownload: false,
        requiresNetwork: false,
      },
    ];
    state.earpiece = 'undetermined';
    state.earpieceAnswer = answer;
    // iOS: the earpiece needs the microphone, so setPlaysOn says needsPermission until the answer is granted.
    const setPlaysOn = fakeLiveSpeech.setPlaysOn.bind(fakeLiveSpeech);
    jest.spyOn(fakeLiveSpeech, 'setPlaysOn').mockImplementation(async (choice) => {
      if (choice.kind === 'earpiece' && state.earpiece !== 'granted') return 'needsPermission';
      return setPlaysOn(choice);
    });
    const connection = fakeGuestConnection();
    connection.setView({ deckTitle: 'Deck', presenterName: 'Sam' } as never);
    const holder = { listen: undefined as unknown as AppListen };
    current = holder;
    function Grab() {
      holder.listen = useAppListen();
      return null;
    }
    ({ unmount } = await renderScreen(
      <AppListenProvider
        connection={connection}
        language="th"
        liveSpeech={fakeLiveSpeech}
        kv={kv}
        postToPage={() => undefined}
        inbox={createPageInbox()}
      >
        <Grab />
        <PlaysOnChips />
      </AppListenProvider>,
    ));
    await act(async () => {
      await grabbed().start();
    });
    expect(state.active).toBe(true);
    state.calls.length = 0;
    fireEvent.press(screen.getByTestId(playsOnTestIds.chip('earpiece')));
    await screen.findByTestId(playsOnTestIds.explainerText);
    expect(grabbed().pendingOutput).toEqual({ kind: 'earpiece' });
    expect(grabbed().playsOn).toEqual({ kind: 'automatic' });
    return state;
  }

  afterEach(() => {
    unmount();
    jest.restoreAllMocks();
  });

  it('EarpieceExplainer_WhenContinueGranted_ShouldApplyEarpieceInTheSession', async () => {
    const state = await mountInSession('granted');
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerContinue));
    await waitFor(() => expect(grabbed().playsOn).toEqual({ kind: 'earpiece' }));
    expect(grabbed().pendingOutput).toBeNull();
    expect(state.playsOn).toEqual({ kind: 'earpiece' });
    expect(state.calls.filter((call) => call === 'setPlaysOn')).toHaveLength(1);
    expect(screen.queryByTestId(playsOnTestIds.explainerText)).not.toBeOnTheScreen();
    expect(screen.queryByTestId(playsOnTestIds.explainerDenied)).not.toBeOnTheScreen();
  });

  it('EarpieceExplainer_WhenContinueDenied_ShouldClearPendingAndShowDeniedText', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    // The setup file may already mock it, and restoring doesn't clear calls from an earlier test.
    openSettings.mockClear();
    const state = await mountInSession('denied');
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerContinue));
    await screen.findByTestId(playsOnTestIds.explainerDenied);
    expect(grabbed().pendingOutput).toBeNull();
    expect(grabbed().earpiece).toBe('denied');
    expect(grabbed().playsOn).toEqual({ kind: 'automatic' });
    expect(state.playsOn).toEqual({ kind: 'automatic' });
    expect(screen.getByTestId(playsOnTestIds.explainerDenied)).toBeOnTheScreen();
    expect(openSettings).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerOpenSettings));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('EarpieceExplainer_WhenNotNowWithRealController_ShouldKeepPlaysOnAndClearPending', async () => {
    await mountInSession('granted');
    fireEvent.press(screen.getByTestId(playsOnTestIds.explainerNotNow));
    await waitFor(() => expect(grabbed().pendingOutput).toBeNull());
    expect(grabbed().playsOn).toEqual({ kind: 'automatic' });
    expect(screen.queryByTestId(playsOnTestIds.explainerText)).not.toBeOnTheScreen();
  });
});

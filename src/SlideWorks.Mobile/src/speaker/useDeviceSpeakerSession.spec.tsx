import { act, screen } from '@testing-library/react-native';
import { platform } from '@slideworks/core/platform';
import { Text } from 'react-native';
import { SESSION_KEY } from '../session/sessionStore';
import { fakeHub } from '../test-support/fakeHub';
import { DEVICE_NAME, mockStorage } from '../test-support/nativeMocks';
import { renderScreen } from '../test-support/renderScreen';
import { signedInApi } from '../test-support/signedInApi';
import {
  aControlTaken,
  aPresentationControl,
  aSpeakerState,
  liveSamples,
} from '../test-support/liveSpeech/builders';
import { RETRY_DELAYS_MS } from './speakerConnection';
import type { SpeakerSession } from './types';
import { useDeviceSpeakerSession } from './useDeviceSpeakerSession';

const origin = 'https://slides.example.org';
const deckId = '7Kq2abcdEFGH';
const presenterPath = `GET /api/decks/${deckId}/presenter`;
const refusal =
  "An unexpected error occurred invoking 'JoinPresentation' on the server. HubException: Deck not found";

let session: SpeakerSession;
function Probe() {
  session = useDeviceSpeakerSession(deckId);
  return (
    <>
      <Text testID="status">{session.status}</Text>
      <Text testID="slide">{session.state?.slide ?? 'none'}</Text>
      <Text testID="mine">{String(session.control.mine)}</Text>
    </>
  );
}

const joined = (overrides = {}) => ({ state: aSpeakerState(overrides), clockMinutes: 0 });
const after = (overrides = {}) => {
  const base = aSpeakerState();
  return aSpeakerState({ seq: base.seq + 1, ...overrides });
};
const joins = (hub: ReturnType<typeof fakeHub>) =>
  hub.invokes.filter((call) => call.method === 'JoinPresentation');

function setUp(slide = 3) {
  mockStorage.secure.set(SESSION_KEY, JSON.stringify({ origin, secret: 'swd_secret' }));
  const api = signedInApi({ [presenterPath]: liveSamples.presenter });
  const hub = fakeHub();
  const me = () => hub.invokes.find((c) => c.method === 'JoinPresentation')?.args[1] as string;
  hub.respond('JoinPresentation', joined({ slide }));
  hub.respond('TakeControl', () =>
    aControlTaken({
      control: aPresentationControl({ clientId: me(), name: 'Me' }),
      captions: { ...aControlTaken().captions, state: 'off' },
    }),
  );
  hub.respond('UpdatePresentation', () => after({ slide: 4 }));
  hub.respond('SetTimer', () => after());
  return { api, hub, me };
}

describe('useDeviceSpeakerSession', () => {
  it('useSpeakerSession_WhenPresenterRead_ShouldGiveTheBigScreenLanguageAndSetIt', async () => {
    const { api } = setUp();
    api.set({ [`PUT /api/decks/${deckId}/look`]: {} });
    await renderScreen(<Probe />);
    expect(await screen.findByText('live')).toBeOnTheScreen();

    expect(session.screenLanguage).toBe(liveSamples.presenter.screenCaptions.language);
    expect(session.screenLanguages).toEqual(liveSamples.presenter.screenCaptions.languages);
    await act(() => session.setScreenLanguage(null));

    expect(api.callsTo(`PUT /api/decks/${deckId}/look`).map((call) => call.body)).toEqual([
      { chrome: { captionsLanguage: null } },
    ]);
  });

  it('useSpeakerSession_WhenReadingInArrives_ShouldReportCountsAndTreatNullAsEmpty', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');

    await act(async () =>
      hub.emit('audienceEvent', {
        type: 'readingIn',
        deckId,
        counts: [{ code: 'th', count: 4, listeners: 0 }],
      }),
    );
    expect(session.reading).toEqual([{ code: 'th', count: 4, listeners: 0 }]);

    await act(async () =>
      hub.emit('audienceEvent', { type: 'readingIn', deckId: 'otherDeck1', counts: [] }),
    );
    expect(session.reading).toEqual([{ code: 'th', count: 4, listeners: 0 }]);

    await act(async () => hub.emit('audienceEvent', { type: 'readingIn', deckId, counts: null }));
    expect(session.reading).toEqual([]);
  });

  it('useSpeakerSession_WhenJoined_ShouldFollowPresentationState', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');

    const [joinedDeck, clientId, role, label, timeZone, resume] = joins(hub)[0].args;
    expect({ joinedDeck, role, label, resume }).toEqual({
      joinedDeck: deckId,
      role: 'phone',
      label: DEVICE_NAME,
      resume: null,
    });
    expect(clientId).toEqual(expect.stringMatching(/\S{16,}/));
    expect(timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(screen.getByTestId('slide')).toHaveTextContent('3');

    await act(async () => hub.emit('presentationState', after({ slide: 7 })));
    expect(screen.getByTestId('slide')).toHaveTextContent('7');
    // Another deck's state and an older seq are dropped.
    await act(async () => hub.emit('presentationState', after({ slide: 9, deckId: 'otherDeck1' })));
    await act(async () => hub.emit('presentationState', aSpeakerState({ slide: 2, seq: 1 })));
    expect(screen.getByTestId('slide')).toHaveTextContent('7');
    // A new epoch is applied even with a lower seq.
    await act(async () =>
      hub.emit('presentationState', aSpeakerState({ epoch: 'restarted', seq: 0, slide: 8 })),
    );
    expect(screen.getByTestId('slide')).toHaveTextContent('8');
  });

  it('useSpeakerSession_WhenJoinAnswerIsOlderThanAnEvent_ShouldKeepTheEvent', async () => {
    const { hub } = setUp();
    let answer: (value: unknown) => void = () => undefined;
    hub.respond('JoinPresentation', () => new Promise((resolve) => (answer = resolve)));
    await renderScreen(<Probe />);

    await act(async () => hub.emit('presentationState', after({ slide: 5 })));
    await act(async () => answer(joined({ slide: 3 })));

    expect(screen.getByTestId('slide')).toHaveTextContent('5');
  });

  it('useSpeakerSession_WhenHubDrops_ShouldReportReconnectingThenRejoin', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');

    await act(async () => hub.drop());
    expect(screen.getByTestId('status')).toHaveTextContent('reconnecting');

    hub.respond('JoinPresentation', { state: after({ slide: 9 }) });
    await act(async () => hub.restore());

    expect(screen.getByTestId('status')).toHaveTextContent('live');
    expect(screen.getByTestId('slide')).toHaveTextContent('9');
    expect(joins(hub)).toHaveLength(2);
  });

  it('useSpeakerSession_WhenJoinFails_ShouldRetryWithBackOffAndStopOnceGone', async () => {
    const { hub } = setUp();
    let attempts = 0;
    hub.respond('JoinPresentation', () => {
      attempts += 1;
      if (attempts <= 2) throw new Error('server failed');
      return joined({ slide: 4 });
    });
    jest.useFakeTimers();
    try {
      await renderScreen(<Probe />);
      await act(async () => jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] + 1));
      expect(attempts).toBe(2);
      await act(async () => jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1] - 100));
      expect(attempts).toBe(2);
      expect(screen.getByTestId('slide')).toHaveTextContent('none');

      await act(async () => jest.advanceTimersByTimeAsync(200));
      expect(attempts).toBe(3);
      expect(screen.getByTestId('slide')).toHaveTextContent('4');
    } finally {
      jest.useRealTimers();
    }
  });

  it('useSpeakerSession_WhenGone_ShouldStopRetryingAFailedJoin', async () => {
    const { hub } = setUp();
    hub.respond('JoinPresentation', () => {
      throw new Error('server failed');
    });
    jest.useFakeTimers();
    try {
      const { unmount } = await renderScreen(<Probe />);
      await act(async () => jest.advanceTimersByTimeAsync(1));
      await unmount();
      const count = hub.invokes.length;

      await act(async () => jest.advanceTimersByTimeAsync(60_000));

      expect(hub.invokes).toHaveLength(count);
    } finally {
      jest.useRealTimers();
    }
  });

  it('useSpeakerSession_WhenHubRefusesTheJoin_ShouldReportNotFoundAndNeverJoinAgain', async () => {
    const { hub } = setUp();
    hub.respond('JoinPresentation', () => {
      throw new Error(refusal);
    });
    jest.useFakeTimers();
    try {
      await renderScreen(<Probe />);
      await act(async () => jest.advanceTimersByTimeAsync(1));
      expect(screen.getByTestId('status')).toHaveTextContent('notFound');

      await act(async () =>
        jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1] * 2),
      );

      expect(joins(hub)).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('useSpeakerSession_WhenDeckNotFound_ShouldReportNotFound', async () => {
    mockStorage.secure.set(SESSION_KEY, JSON.stringify({ origin, secret: 'swd_secret' }));
    signedInApi({ [presenterPath]: { status: 404, body: { error: 'Not found' } } });
    fakeHub().respond('JoinPresentation', joined());

    await renderScreen(<Probe />);

    expect(await screen.findByText('notFound')).toBeOnTheScreen();
  });

  it('useSpeakerSession_WhenConnecting_ShouldSendTheBearerForTheSignedInOriginOnly', async () => {
    const { hub } = setUp();
    const { runtime } = await renderScreen(<Probe />);
    await screen.findByText('live');

    expect(hub.auth?.kind).toBe('bearer');
    const auth = hub.auth as Extract<typeof hub.auth, { kind: 'bearer' }>;
    expect(platform().apiOrigin()).toBe(origin);
    expect(auth.secret()).toBe('swd_secret');
    runtime.session.clearSecret();
    expect(auth.secret()).toBeNull();
  });

  it('useSpeakerSession_WhenJoined_ShouldTakeControlOnceAndNeverOnARejoin', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');
    const takes = () => hub.invokes.filter((call) => call.method === 'TakeControl');
    expect(takes()).toHaveLength(1);
    expect(takes()[0].args).toEqual([deckId]);
    expect(screen.getByTestId('mine')).toHaveTextContent('true');

    await act(async () => hub.drop());
    await act(async () => hub.restore());

    expect(joins(hub)).toHaveLength(2);
    expect(takes()).toHaveLength(1);
  });

  it('useSpeakerSession_WhenAnotherPhoneTakesControl_ShouldReportItAndTakeBackOnRequest', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');

    await act(async () =>
      hub.emit('presentationControl', aPresentationControl({ clientId: 'other', name: 'Sam Lee' })),
    );
    expect(session.control).toEqual({ mine: false, name: 'Sam Lee', handedCaptions: false });

    await act(async () => session.takeControl());
    expect(session.control.mine).toBe(true);
  });

  it('useSpeakerSession_WhenTheTakeFoundSubtitlesRunning_ShouldSetHandedCaptions', async () => {
    const { hub, me } = setUp();
    hub.respond('TakeControl', () =>
      aControlTaken({
        control: aPresentationControl({ clientId: me(), name: 'Me' }),
        captions: { ...aControlTaken().captions, state: 'paused', pausedBy: 'handedOver' },
      }),
    );
    await renderScreen(<Probe />);
    await screen.findByText('live');

    expect(session.control).toEqual({ mine: true, name: 'Me', handedCaptions: true });
  });

  it('useSpeakerSession_WhenNotInControl_ShouldLeaveTheStateUnchanged', async () => {
    const { hub } = setUp();
    hub.respond('UpdatePresentation', () => {
      throw new Error('HubException: not_in_control');
    });
    await renderScreen(<Probe />);
    await screen.findByText('live');

    await act(async () => session.move({ slide: 4, step: 0 }));

    expect(screen.getByTestId('slide')).toHaveTextContent('3');
    expect(screen.getByTestId('status')).toHaveTextContent('live');
  });

  it('useSpeakerSession_WhenMoved_ShouldSendTheWholePositionAndShowTheAnswer', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');

    await act(async () => session.move({ black: true }));

    const call = hub.invokes.find((c) => c.method === 'UpdatePresentation');
    expect(call?.args).toEqual([
      deckId,
      { slide: 3, step: aSpeakerState().step, black: true, skipDeepDives: false },
    ]);
    expect(screen.getByTestId('slide')).toHaveTextContent('4');

    await act(async () => session.timer('pause'));
    expect(hub.invokes.find((c) => c.method === 'SetTimer')?.args).toEqual([deckId, 'pause']);
  });

  it('SpeakerHubLease_WhenReconnected_ShouldFireOnRejoinedAfterJoinPresentation', async () => {
    const { hub } = setUp();
    await renderScreen(<Probe />);
    await screen.findByText('live');
    const order: string[] = [];
    session.hub.onRejoined(() => order.push(`rejoined after ${joins(hub).length} joins`));
    expect(session.hub.slide()).toBe(3);

    await act(async () => hub.drop());
    await act(async () => hub.restore());
    expect(order).toEqual(['rejoined after 2 joins']);

    await act(async () => session.hub.rejoin());
    expect(order).toHaveLength(2);
  });

  it('SpeakerHubLease_WhenListenerAddedDuringFirstRender_ShouldStillHearTheRejoin', async () => {
    const { hub } = setUp();
    const heard: number[] = [];
    let registered = false;
    function EarlyProbe() {
      session = useDeviceSpeakerSession(deckId);
      // During render: before the effect has opened the connection.
      if (!registered) {
        registered = true;
        session.hub.onRejoined(() => heard.push(joins(hub).length));
      }
      return <Text testID="status">{session.status}</Text>;
    }
    await renderScreen(<EarlyProbe />);
    await screen.findByText('live');
    expect(heard).toEqual([]);

    await act(async () => hub.drop());
    await act(async () => hub.restore());
    expect(heard).toEqual([2]);
  });
});

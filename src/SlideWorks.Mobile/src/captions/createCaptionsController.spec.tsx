import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import {
  fakeModelStore,
  fakeSpeakerHubLease,
  type FakeSpeakerHubLease,
} from '../test-support/liveSpeech/fakes';
import { aSpeechModels } from '../test-support/liveSpeech/builders';
import type { HeardLine, SpeechEngine } from '../speech/types';
import {
  createCaptionsController,
  MIC_DENIED,
  type CaptionsControllerDeps,
} from './createCaptionsController';

const model = (id: string, purpose: 'stt' | 'vad', languages: string[]): SpeechModelView => ({
  ...aSpeechModels().models[0],
  id,
  purpose,
  languages,
});
const ready = (id: string, purpose: 'stt' | 'vad') => ({
  id,
  purpose,
  lang: null,
  state: 'ready' as const,
  bytes: 1,
  receivedBytes: 1,
  error: null,
});

// Jest's fake clock drives Date.now(), which is the controller's `now` and every line's heardAtMs: no real delays.
beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  jest.useRealTimers();
});

type Gate = { release: () => void; fail: (error: Error) => void };
const deferred = (): [Promise<void>, Gate] => {
  let gate: Gate = { release: () => undefined, fail: () => undefined };
  const promise = new Promise<void>((resolve, reject) => {
    gate = { release: resolve, fail: reject };
  });
  return [promise, gate];
};

function setup(over: Partial<CaptionsControllerDeps> = {}, options: { slowStop?: boolean } = {}) {
  const hub: FakeSpeakerHubLease = fakeSpeakerHubLease(7);
  hub.respond('SetCaptions', {});
  hub.respond('SendCaption', undefined);
  // The wire: `link.down` fails every call (recorded first); `link.fail` fails one call of a method, after letting `after` calls through.
  const link = {
    down: false,
    fail: [] as { method: string; error: Error; after: number }[],
  };
  const answer = hub.invoke;
  hub.invoke = ((method: string, ...args: unknown[]) => {
    const result = answer(method, ...args);
    if (link.down) return Promise.reject(new Error('Not connected'));
    const next = link.fail.find((f) => f.method === method);
    if (next && next.after-- <= 0) {
      link.fail.splice(link.fail.indexOf(next), 1);
      return Promise.reject(next.error);
    }
    return result;
  }) as typeof hub.invoke;
  const models = fakeModelStore(
    [model('vad', 'vad', []), model('en', 'stt', ['en']), model('th', 'stt', ['th'])],
    [ready('vad', 'vad'), ready('en', 'stt'), ready('th', 'stt')],
  );
  const engines: {
    langs: string[];
    micId: string | null;
    stopped: boolean;
    finishStop: () => void;
    emit: (l: Partial<HeardLine>) => void;
  }[] = [];
  let appState: (s: string) => void = () => undefined;
  const controller = createCaptionsController({
    hub,
    deckId: () => 'deck1',
    models,
    createEngine: (_m, langs, micId) => {
      const rec = {
        langs,
        micId,
        stopped: false,
        finishStop: (() => undefined) as () => void,
        emit: (() => undefined) as (l: Partial<HeardLine>) => void,
      };
      engines.push(rec);
      const engine: SpeechEngine = {
        start: (onLine) => {
          rec.emit = (l) =>
            onLine({
              kind: 'final',
              seq: 1,
              lang: 'en',
              text: 'hi',
              confidence: 1,
              heardAtMs: Date.now(),
              sttMs: 5,
              modelId: 'en',
              ...l,
            });
          return Promise.resolve();
        },
        stop: () => {
          rec.stopped = true;
          if (!options.slowStop) return Promise.resolve();
          const [promise, gate] = deferred();
          rec.finishStop = gate.release;
          return promise;
        },
      };
      return Promise.resolve(engine);
    },
    mic: { check: () => Promise.resolve('granted'), request: () => Promise.resolve('granted') },
    microphones: { list: () => [], saved: () => null, save: () => undefined },
    onAppState: (l) => {
      appState = l;
      return () => undefined;
    },
    now: () => Date.now(),
    ...over,
  });
  controller.attach();
  return {
    controller,
    hub,
    link,
    engines,
    advance: (ms: number) => jest.advanceTimersByTime(ms),
    appState: (s: string) => appState(s),
  };
}
const calls = (hub: FakeSpeakerHubLease, method: string) =>
  hub.invokes.filter((i) => i.method === method);
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('CaptionsController', () => {
  it('WhenStarted_ShouldSetLiveThenSendLines', async () => {
    const t = setup();
    await t.controller.start();
    t.engines[0].emit({});
    await flush();
    expect(t.controller.snapshot().state).toBe('live');
    expect(t.hub.invokes.map((i) => i.method)).toEqual(['SetCaptions', 'SendCaption']);
    expect((t.hub.invokes[1].args[1] as { slide: number }).slide).toBe(7);
  });

  it('WhenPaused_ShouldStopEngineAndSendPausedBySpeaker', async () => {
    const t = setup();
    await t.controller.start();
    await t.controller.pause();
    expect(t.engines[0].stopped).toBe(true);
    expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'speaker' });
    expect(calls(t.hub, 'SetCaptions')[1].args[1]).toMatchObject({
      state: 'paused',
      pausedBy: 'speaker',
    });
  });

  it('WhenAppBackgrounded_ShouldPauseLeftAppAndReleaseMic', async () => {
    const t = setup();
    await t.controller.start();
    t.appState('background');
    await flush();
    expect(t.engines[0].stopped).toBe(true);
    expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'leftApp' });
    expect(calls(t.hub, 'SetCaptions')[1].args[1]).toMatchObject({ pausedBy: 'leftApp' });
  });

  it('WhenReconnected_ShouldSendOnlyLinesHeardInLast30s', async () => {
    const t = setup();
    await t.controller.start();
    t.controller.setConnected(false);
    t.engines[0].emit({ seq: 1, text: 'old' });
    t.advance(20_000);
    t.engines[0].emit({ seq: 2, text: 'mid' });
    t.advance(15_000);
    t.engines[0].emit({ seq: 3, text: 'new' });
    await flush();
    expect(t.controller.snapshot().state).toBe('offline');
    expect(calls(t.hub, 'SendCaption')).toHaveLength(0);
    t.hub.fireRejoined();
    await flush();
    const sent = t.hub.invokes.slice(1).map((i) => i.method);
    expect(sent).toEqual(['SetCaptions', 'SendCaption', 'SendCaption']);
    expect(calls(t.hub, 'SendCaption').map((c) => (c.args[1] as { text: string }).text)).toEqual([
      'mid',
      'new',
    ]);
    expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
  });

  it('WhenMicUndeterminedAndGranted_ShouldAskOnceAndStart', async () => {
    const request = jest.fn(() => Promise.resolve('granted' as const));
    const t = setup({ mic: { check: () => Promise.resolve('undetermined'), request } });
    await t.controller.start();
    expect(request).toHaveBeenCalledTimes(1);
    expect(t.controller.snapshot()).toMatchObject({ state: 'live', mic: 'granted' });
  });

  it('WhenMicDenied_ShouldReportDeniedAndStayOff', async () => {
    const t = setup({
      mic: {
        check: () => Promise.resolve('undetermined'),
        request: () => Promise.resolve('denied'),
      },
    });
    await t.controller.start();
    expect(t.controller.snapshot()).toMatchObject({
      state: 'off',
      mic: 'denied',
      error: MIC_DENIED,
    });
    expect(t.engines).toHaveLength(0);
    expect(t.hub.invokes).toHaveLength(0);
  });

  it('WhenListeningChanged_ShouldRestartEngineWithThoseLanguages', async () => {
    const t = setup();
    await t.controller.start();
    t.controller.setListening(['th']);
    await flush();
    expect(t.engines[0].stopped).toBe(true);
    expect(t.engines[1].langs).toEqual(['th']);
    expect(calls(t.hub, 'SetCaptions')[1].args[1]).toMatchObject({ listening: ['th'] });
  });

  it('WhenModelsMissing_ShouldNeedSetup', async () => {
    const t = setup({ models: fakeModelStore([model('en', 'stt', ['en'])], []) });
    await t.controller.start();
    expect(t.controller.snapshot().state).toBe('needsSetup');
  });

  it('WhenControlLost_ShouldStopEngineAndSendNothing', async () => {
    const t = setup();
    await t.controller.start();
    t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
    await flush();
    expect(t.engines[0].stopped).toBe(true);
    expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
    expect(t.hub.invokes).toHaveLength(1);
  });

  it('WhenControlReturnsWithHandedCaptions_ShouldStart', async () => {
    const t = setup();
    await t.controller.start();
    t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
    await flush();
    t.controller.setControl({ mine: true, name: null, handedCaptions: true });
    await flush();
    expect(t.engines).toHaveLength(2);
    expect(t.controller.snapshot().state).toBe('live');
  });

  it('WhenControlReturnsWithoutHandedCaptions_ShouldStayPaused', async () => {
    const t = setup();
    await t.controller.start();
    t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
    await flush();
    t.controller.setControl({ mine: true, name: null, handedCaptions: false });
    await flush();
    expect(t.engines).toHaveLength(1);
    expect(t.controller.snapshot().state).toBe('paused');
  });

  it('WhenControlReturnsButMicDenied_ShouldStayPaused', async () => {
    const t = setup({
      mic: { check: () => Promise.resolve('denied'), request: () => Promise.resolve('denied') },
    });
    t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
    t.controller.setControl({ mine: true, name: null, handedCaptions: true });
    await flush();
    expect(t.engines).toHaveLength(0);
    expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
  });

  it('WhenNotInControlRefused_ShouldPauseOnceWithoutLooping', async () => {
    const t = setup();
    await t.controller.start();
    t.hub.invoke = ((method: string, ...args: unknown[]) => {
      t.hub.invokes.push({ method, args });
      return Promise.reject(new Error('An unexpected error: not_in_control'));
    }) as typeof t.hub.invoke;
    t.engines[0].emit({});
    await flush();
    expect(t.engines[0].stopped).toBe(true);
    expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
    expect(calls(t.hub, 'SendCaption')).toHaveLength(1);
  });

  it('WhenNotPresenting_ShouldRejoinOnceThenReportError', async () => {
    const t = setup();
    await t.controller.start();
    t.hub.invoke = ((method: string, ...args: unknown[]) => {
      t.hub.invokes.push({ method, args });
      return Promise.reject(new Error('Not presenting'));
    }) as typeof t.hub.invoke;
    t.engines[0].emit({ seq: 1 });
    t.engines[0].emit({ seq: 2 });
    await flush();
    expect(t.hub.rejoins).toBe(1);
    expect(t.controller.snapshot().error).toBe('Not presenting');
  });

  const captionStates = (hub: FakeSpeakerHubLease) =>
    calls(hub, 'SetCaptions').map((c) => {
      const u = c.args[1] as { state: string; pausedBy: string | null };
      return u.pausedBy ? `${u.state}:${u.pausedBy}` : u.state;
    });
  const sentSegments = (hub: FakeSpeakerHubLease) =>
    calls(hub, 'SendCaption').map((c) => c.args[1] as { seq: number; text: string; kind: string });
  const refusal = (text: string) => new Error(`An unexpected error occurred: ${text}`);

  describe('the microphone', () => {
    const phone = { id: 'b1', name: 'This phone', kind: 'phone' as const };
    const jabra = { id: 'bt9', name: 'Jabra Talk 30', kind: 'bluetooth' as const };
    const microphones = (
      saved: { name: string; kind: 'phone' | 'bluetooth' } | null,
      connected = [phone, jabra],
    ) => {
      const save = jest.fn();
      return { save, deps: { list: () => connected, saved: () => saved, save } };
    };

    it('WhenNothingIsChosen_ShouldLetThePhonePick', async () => {
      const m = microphones(null);
      const t = setup({ microphones: m.deps });
      await t.controller.start();
      expect(t.engines[0].micId).toBeNull();
      expect(t.controller.snapshot().microphone).toBeNull();
    });

    it('WhenTheSavedMicIsConnected_ShouldListenThroughIt', async () => {
      const m = microphones({ name: 'Jabra Talk 30', kind: 'bluetooth' });
      const t = setup({ microphones: m.deps });
      await t.controller.start();
      expect(t.engines[0].micId).toBe('bt9');
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', microphones: [phone, jabra] });
    });

    it('WhenTheSavedMicIsNotConnected_ShouldLetThePhonePick', async () => {
      const m = microphones({ name: 'Jabra Talk 30', kind: 'bluetooth' }, [phone]);
      const t = setup({ microphones: m.deps });
      await t.controller.start();
      expect(t.engines[0].micId).toBeNull();
      expect(t.controller.snapshot()).toMatchObject({
        state: 'live',
        microphone: { name: 'Jabra Talk 30', kind: 'bluetooth' },
      });
    });

    it('WhenChosenWhileLive_ShouldSaveItAndRestartOnIt', async () => {
      const m = microphones(null);
      const t = setup({ microphones: m.deps });
      await t.controller.start();
      t.controller.setMicrophone({ name: 'Jabra Talk 30', kind: 'bluetooth' });
      await flush();
      expect(m.save).toHaveBeenCalledWith({ name: 'Jabra Talk 30', kind: 'bluetooth' });
      expect(t.engines[0].stopped).toBe(true);
      expect(t.engines[1].micId).toBe('bt9');
      expect(t.controller.snapshot().state).toBe('live');
    });

    it('WhenChosenWhileOff_ShouldSaveItWithoutStarting', async () => {
      const m = microphones(null);
      const t = setup({ microphones: m.deps });
      t.controller.setMicrophone({ name: 'This phone', kind: 'phone' });
      await flush();
      expect(m.save).toHaveBeenCalledWith({ name: 'This phone', kind: 'phone' });
      expect(t.engines).toHaveLength(0);
      expect(t.controller.snapshot().microphone).toEqual({ name: 'This phone', kind: 'phone' });
    });

    it('WhenListed_ShouldShowTheConnectedMics', () => {
      const t = setup({ microphones: microphones(null).deps });
      t.controller.listMicrophones();
      expect(t.controller.snapshot().microphones).toEqual([phone, jabra]);
    });

    it('WhenListingFails_ShouldShowNoMicsAndStillStart', async () => {
      const t = setup({
        microphones: {
          list: () => {
            throw new Error('no session');
          },
          saved: () => ({ name: 'Jabra Talk 30', kind: 'bluetooth' }),
          save: () => undefined,
        },
      });
      t.controller.listMicrophones();
      expect(t.controller.snapshot().microphones).toEqual([]);
      await t.controller.start();
      expect(t.engines[0].micId).toBeNull();
      expect(t.controller.snapshot().state).toBe('live');
    });
  });

  describe('lifecycle ordering', () => {
    it('WhenPausedThenResumedWhileEngineStops_ShouldRunOneEngineAndNeverSendPausedAfterLive', async () => {
      const t = setup({}, { slowStop: true });
      await t.controller.start();
      const paused = t.controller.pause();
      const resumed = t.controller.resume();
      await flush();
      // The old engine is still stopping: no second engine yet.
      expect(t.engines).toHaveLength(1);
      expect(t.engines[0].stopped).toBe(true);
      t.engines[0].finishStop();
      await flush();
      await Promise.all([paused, resumed]);
      expect(t.engines).toHaveLength(2);
      expect(t.engines[1].stopped).toBe(false);
      expect(captionStates(t.hub)).toEqual(['live', 'live']);
      expect(t.controller.snapshot().state).toBe('live');
    });

    it('WhenResumedThenPausedWhileEngineStops_ShouldEndPausedWithOnlyPausedLast', async () => {
      const t = setup({}, { slowStop: true });
      await t.controller.start();
      void t.controller.pause();
      void t.controller.resume();
      void t.controller.pause();
      await flush();
      t.engines[0].finishStop();
      await flush();
      expect(t.engines).toHaveLength(1);
      expect(captionStates(t.hub)).toEqual(['live', 'paused:speaker']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'speaker' });
    });

    it('WhenPausedAndResumedInOrder_ShouldSendPausedThenLive', async () => {
      const t = setup();
      await t.controller.start();
      await t.controller.pause();
      await t.controller.resume();
      expect(captionStates(t.hub)).toEqual(['live', 'paused:speaker', 'live']);
      expect(t.engines).toHaveLength(2);
    });

    it('WhenPausedWhileMicPermissionIsPending_ShouldNeverCreateAnEngine', async () => {
      const [asked, answer] = deferred();
      const t = setup({
        mic: {
          check: () => Promise.resolve('undetermined'),
          request: () => asked.then(() => 'granted' as const),
        },
      });
      const starting = t.controller.start();
      await flush();
      expect(t.controller.snapshot().state).toBe('starting');
      const pausing = t.controller.pause();
      answer.release();
      await Promise.all([starting, pausing]);
      expect(t.engines).toHaveLength(0);
      expect(captionStates(t.hub)).toEqual(['paused:speaker']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'speaker' });
    });
  });

  describe('while the hub is down', () => {
    it('WhenStartedWhileDown_ShouldListenOfflineAndSendLiveThenQueueOnRejoin', async () => {
      const t = setup();
      t.controller.setConnected(false);
      await t.controller.start();
      expect(t.engines).toHaveLength(1);
      expect(t.controller.snapshot()).toMatchObject({ state: 'offline', error: null });
      expect(t.hub.invokes).toHaveLength(0);

      t.engines[0].emit({ seq: 1, text: 'one' });
      t.engines[0].emit({ seq: 2, text: 'two' });
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'offline', queued: 2 });

      t.hub.fireRejoined();
      await flush();
      expect(t.hub.invokes.map((i) => i.method)).toEqual([
        'SetCaptions',
        'SendCaption',
        'SendCaption',
      ]);
      expect(captionStates(t.hub)).toEqual(['live']);
      expect(sentSegments(t.hub).map((x) => x.text)).toEqual(['one', 'two']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0, error: null });
    });

    it('WhenOffline_ShouldNeverQueueOrResendPartials', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      t.engines[0].emit({ kind: 'partial', seq: 1, text: 'he' });
      t.engines[0].emit({ kind: 'partial', seq: 1, text: 'hell' });
      t.engines[0].emit({ kind: 'final', seq: 1, text: 'hello' });
      t.engines[0].emit({ kind: 'partial', seq: 2, text: 'wor' });
      await flush();
      expect(t.controller.snapshot().queued).toBe(1);
      t.hub.fireRejoined();
      await flush();
      expect(sentSegments(t.hub).map((x) => `${x.kind}:${x.text}`)).toEqual(['final:hello']);
    });

    it('WhenBackgroundedDuringReconnect_ShouldSendPausedLeftAppAfterRejoinInsteadOfLive', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      t.appState('background');
      await flush();
      expect(t.engines[0].stopped).toBe(true);
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'leftApp' });
      expect(captionStates(t.hub)).toEqual(['live']);

      t.hub.fireRejoined();
      await flush();
      expect(captionStates(t.hub)).toEqual(['live', 'paused:leftApp']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'leftApp' });
    });

    it('WhenPausedSendFailsThenRejoined_ShouldKeepThePausedUpdate', async () => {
      const t = setup();
      await t.controller.start();
      t.link.fail.push({ method: 'SetCaptions', error: new Error('boom'), after: 0 });
      await t.controller.pause();
      expect(t.controller.snapshot().error).toBe('boom');
      t.hub.fireRejoined();
      await flush();
      expect(captionStates(t.hub)).toEqual(['live', 'paused:speaker', 'paused:speaker']);
      expect(t.controller.snapshot().state).toBe('paused');
    });
  });

  describe('the queue', () => {
    it('WhenASendFailsOnRecovery_ShouldKeepThatLineAndTheRestInOrderAndStayTruthful', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      for (const [seq, text] of [
        [1, 'a'],
        [2, 'b'],
        [3, 'c'],
      ] as const)
        t.engines[0].emit({ seq, text });
      await flush();
      // a goes through, b fails.
      t.link.fail.push({ method: 'SendCaption', error: new Error('socket closed'), after: 1 });
      t.hub.fireRejoined();
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'offline', queued: 2 });
      expect(sentSegments(t.hub).map((x) => x.text)).toEqual(['a', 'b']);

      t.hub.fireRejoined();
      await flush();
      expect(sentSegments(t.hub).map((x) => x.text)).toEqual(['a', 'b', 'b', 'c']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
    });

    it('WhenLinesAreOlderThan30sOnRecovery_ShouldDropThemAndReportQueuedTruthfully', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      t.engines[0].emit({ seq: 1, text: 'old' });
      await flush();
      expect(t.controller.snapshot().queued).toBe(1);
      t.advance(31_000);
      t.hub.fireRejoined();
      await flush();
      expect(calls(t.hub, 'SendCaption')).toHaveLength(0);
      expect(t.controller.snapshot().queued).toBe(0);
    });
  });

  describe('seq', () => {
    it('WhenAPartialAndItsFinalAreHeard_ShouldShareOneSeq', async () => {
      const t = setup();
      await t.controller.start();
      t.engines[0].emit({ kind: 'partial', seq: 1, text: 'he' });
      t.engines[0].emit({ kind: 'final', seq: 1, text: 'hello' });
      await flush();
      expect(sentSegments(t.hub).map((x) => x.seq)).toEqual([1, 1]);
    });

    it('WhenTheEngineRestartsWhileOffline_ShouldNeverRepeatOrDescend', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      t.engines[0].emit({ seq: 1, text: 'a' });
      t.engines[0].emit({ seq: 2, text: 'b' });
      t.controller.setListening(['th']);
      await flush();
      expect(t.engines).toHaveLength(2);
      t.engines[1].emit({ seq: 1, text: 'c' });
      t.engines[1].emit({ seq: 2, text: 'd' });
      await flush();
      t.hub.fireRejoined();
      await flush();
      expect(sentSegments(t.hub).map((x) => [x.text, x.seq])).toEqual([
        ['a', 1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
      ]);
      expect(t.controller.snapshot().heard.map((h) => h.seq)).toEqual([2, 3, 4]);
    });
  });

  describe('the setup gate', () => {
    it('WhenOneSelectedLanguageHasNoReadyModel_ShouldNeedSetup', async () => {
      const t = setup({
        models: fakeModelStore(
          [model('vad', 'vad', []), model('en', 'stt', ['en']), model('th', 'stt', ['th'])],
          [ready('vad', 'vad'), ready('en', 'stt')],
        ),
      });
      t.controller.setListening(['en', 'th']);
      await t.controller.start();
      expect(t.controller.snapshot().state).toBe('needsSetup');
      expect(t.engines).toHaveLength(0);
    });

    it('WhenEverySelectedLanguageIsReadyButNotTheVad_ShouldNeedSetup', async () => {
      const t = setup({
        models: fakeModelStore(
          [model('vad', 'vad', []), model('en', 'stt', ['en'])],
          [ready('en', 'stt')],
        ),
      });
      await t.controller.start();
      expect(t.controller.snapshot().state).toBe('needsSetup');
    });

    it('WhenEverySelectedLanguageAndTheVadAreReady_ShouldStart', async () => {
      const t = setup();
      t.controller.setListening(['en', 'th']);
      await t.controller.start();
      expect(t.engines[0].langs).toEqual(['en', 'th']);
      expect(t.controller.snapshot().state).toBe('live');
    });
  });

  describe('keep the transcript', () => {
    it('WhenTheUpdateFails_ShouldReportItAndSendItAfterTheNextRejoin', async () => {
      const t = setup();
      await t.controller.start();
      t.link.fail.push({ method: 'SetCaptions', error: new Error('boom'), after: 0 });
      t.controller.setKeepTranscript(true);
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ keepTranscript: true, error: 'boom' });
      t.hub.fireRejoined();
      await flush();
      const last = calls(t.hub, 'SetCaptions').at(-1)?.args[1];
      expect(last).toMatchObject({ state: 'live', keepTranscript: true });
      expect(t.controller.snapshot().error).toBeNull();
    });
  });

  describe('refusals', () => {
    it('WhenCaptionsAreNotLive_ShouldSendLiveAndTheLineOnceAndNotLoop', async () => {
      const t = setup();
      await t.controller.start();
      t.link.fail.push({ method: 'SendCaption', error: refusal('captions_not_live'), after: 0 });
      t.engines[0].emit({ seq: 1, text: 'hi' });
      await flush();
      expect(t.hub.invokes.map((i) => i.method)).toEqual([
        'SetCaptions',
        'SendCaption',
        'SetCaptions',
        'SendCaption',
      ]);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
    });

    it('WhenCaptionsAreStillNotLiveOnTheRetry_ShouldStopRetryingAndGoOffline', async () => {
      const t = setup();
      await t.controller.start();
      t.link.fail.push({ method: 'SendCaption', error: refusal('captions_not_live'), after: 0 });
      t.link.fail.push({ method: 'SendCaption', error: refusal('captions_not_live'), after: 0 });
      t.engines[0].emit({ seq: 1, text: 'hi' });
      await flush();
      expect(calls(t.hub, 'SendCaption')).toHaveLength(2);
      expect(calls(t.hub, 'SetCaptions')).toHaveLength(2);
      expect(t.controller.snapshot()).toMatchObject({ state: 'offline', queued: 1 });
    });

    it('WhenALineIsBad_ShouldDropItAndSendTheNext', async () => {
      const t = setup();
      await t.controller.start();
      t.link.fail.push({ method: 'SendCaption', error: refusal('bad_caption'), after: 0 });
      t.engines[0].emit({ seq: 1, text: 'bad' });
      t.engines[0].emit({ seq: 2, text: 'good' });
      await flush();
      expect(sentSegments(t.hub).map((x) => x.text)).toEqual(['bad', 'good']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
    });
  });

  describe('review round 2', () => {
    // Holds the next SendCaption open until the returned gate is released.
    const holdSend = (t: ReturnType<typeof setup>): Gate => {
      const [held, gate] = deferred();
      const real = t.hub.invoke;
      t.hub.invoke = ((method: string, ...args: unknown[]) => {
        if (method !== 'SendCaption') return real(method, ...args);
        t.hub.invokes.push({ method, args });
        return held;
      }) as typeof t.hub.invoke;
      return gate;
    };
    // A final heard offline, then the hub returns: the rejoin's delivery is mid-send when this resolves.
    const midSendDelivery = async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setConnected(false);
      t.engines[0].emit({ seq: 1, text: 'queued' });
      await flush();
      t.controller.setConnected(true);
      const gate = holdSend(t);
      t.hub.fireRejoined();
      await flush();
      expect(calls(t.hub, 'SendCaption')).toHaveLength(1);
      return { t, gate };
    };

    it('WhenPausedWhileDeliveryIsMidSend_ShouldStayPaused', async () => {
      const { t, gate } = await midSendDelivery();
      void t.controller.pause();
      gate.release();
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'speaker' });
      expect(captionStates(t.hub).at(-1)).toBe('paused:speaker');
    });

    it('WhenStoppedWhileDeliveryIsMidSend_ShouldStayOff', async () => {
      const { t, gate } = await midSendDelivery();
      void t.controller.stop();
      gate.release();
      await flush();
      expect(t.controller.snapshot().state).toBe('off');
      expect(captionStates(t.hub).at(-1)).toBe('off');
    });

    it('WhenControlLostWhileDeliveryIsMidSend_ShouldStayHandedOver', async () => {
      const { t, gate } = await midSendDelivery();
      t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
      gate.release();
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
    });

    it('WhenEveryCallIsRefusedNotPresenting_ShouldRejoinOnceNotForever', async () => {
      const t = setup();
      t.hub.invoke = ((method: string, ...args: unknown[]) => {
        t.hub.invokes.push({ method, args });
        return Promise.reject(new Error('Not presenting'));
      }) as typeof t.hub.invoke;
      await t.controller.start();
      for (let i = 0; i < 5; i++) await flush();
      expect(t.hub.rejoins).toBe(1);
      expect(t.controller.snapshot().error).toBe('Not presenting');
    });

    it('WhenStoppedAfterRegainingControlWithoutReadyMic_ShouldStillSendOff', async () => {
      let granted = true;
      const t = setup({
        mic: {
          check: () => Promise.resolve(granted ? 'granted' : 'denied'),
          request: () => Promise.resolve('denied'),
        },
      });
      await t.controller.start();
      t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
      await flush();
      granted = false;
      t.controller.setControl({ mine: true, name: null, handedCaptions: true });
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
      await t.controller.stop();
      expect(captionStates(t.hub).at(-1)).toBe('off');
    });

    it('WhenStoppedWhileControlIsLost_ShouldSendNothing', async () => {
      const t = setup();
      await t.controller.start();
      t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
      await flush();
      await t.controller.stop();
      t.controller.setControl({ mine: true, name: null, handedCaptions: false });
      await flush();
      expect(captionStates(t.hub)).toEqual(['live']);
      expect(t.hub.invokes.map((i) => i.method)).toEqual(['SetCaptions']);
      expect(t.controller.snapshot()).toMatchObject({ state: 'off', pausedBy: null, error: null });
    });

    it('WhenPausedWhileTheMicCheckIsPending_ShouldNeverOpenThePermissionPrompt', async () => {
      let resolveCheck: (p: 'undetermined') => void = () => undefined;
      const request = jest.fn(() => Promise.resolve('granted' as const));
      const t = setup({
        mic: {
          check: () =>
            new Promise<'undetermined'>((resolve) => {
              resolveCheck = resolve;
            }),
          request,
        },
      });
      void t.controller.start();
      await flush();
      void t.controller.pause();
      resolveCheck('undetermined');
      await flush();
      expect(request).not.toHaveBeenCalled();
      expect(t.engines).toHaveLength(0);
      expect(t.controller.snapshot().state).toBe('paused');
    });

    it('WhenDisposedWhileASendIsHeldAndAKeepTranscriptIsQueued_ShouldSendNoSetCaptions', async () => {
      const t = setup();
      await t.controller.start();
      const gate = holdSend(t);
      t.engines[0].emit({ seq: 1, text: 'hi' });
      await flush();
      t.controller.setKeepTranscript(true);
      t.controller.dispose();
      gate.release();
      await flush();
      expect(captionStates(t.hub)).toEqual(['live']);
    });

    it('WhenAFinalIsHeardThenListeningChangesAtOnce_ShouldSendItAfterLiveAndBeforeTheNextLine', async () => {
      const t = setup();
      await t.controller.start();
      t.engines[0].emit({ seq: 1, text: 'one' });
      t.controller.setListening(['th']);
      await flush();
      expect(t.engines).toHaveLength(2);
      t.engines[1].emit({ seq: 1, text: 'two' });
      await flush();
      expect(t.hub.invokes.map((i) => i.method)).toEqual([
        'SetCaptions',
        'SetCaptions',
        'SendCaption',
        'SendCaption',
      ]);
      expect(sentSegments(t.hub).map((x) => [x.text, x.seq])).toEqual([
        ['one', 1],
        ['two', 2],
      ]);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
    });

    describe('engine failures', () => {
      const stopRejects = (): Partial<CaptionsControllerDeps> => ({
        createEngine: () =>
          Promise.resolve({
            start: () => Promise.resolve(),
            stop: () => Promise.reject(new Error('stop boom')),
          }),
      });
      const goodEngine: SpeechEngine = {
        start: () => Promise.resolve(),
        stop: () => Promise.resolve(),
      };

      it('WhenStopRejectsDuringPause_ShouldReportItAndStillSendPaused', async () => {
        const t = setup(stopRejects());
        await t.controller.start();
        await t.controller.pause();
        expect(t.controller.snapshot()).toMatchObject({ state: 'paused', error: 'stop boom' });
        expect(captionStates(t.hub)).toEqual(['live', 'paused:speaker']);
      });

      it('WhenStopRejectsDuringStop_ShouldReportItAndStillSendOff', async () => {
        const t = setup(stopRejects());
        await t.controller.start();
        await t.controller.stop();
        expect(t.controller.snapshot()).toMatchObject({ state: 'off', error: 'stop boom' });
        expect(captionStates(t.hub)).toEqual(['live', 'off']);
      });

      it('WhenStopRejectsDuringSetListening_ShouldReportItAndStillRestart', async () => {
        let created = 0;
        const t = setup({
          createEngine: () => {
            created += 1;
            return Promise.resolve(
              created === 1
                ? {
                    start: () => Promise.resolve(),
                    stop: () => Promise.reject(new Error('stop boom')),
                  }
                : goodEngine,
            );
          },
        });
        await t.controller.start();
        t.controller.setListening(['th']);
        await flush();
        expect(created).toBe(2);
        expect(captionStates(t.hub)).toEqual(['live', 'live']);
        expect(t.controller.snapshot()).toMatchObject({ state: 'live', error: 'stop boom' });
      });

      it('WhenCreateEngineRejectsAfterSetListening_ShouldSendOff', async () => {
        let created = 0;
        const t = setup({
          createEngine: () => {
            created += 1;
            return created === 1
              ? Promise.resolve(goodEngine)
              : Promise.reject(new Error('no engine'));
          },
        });
        await t.controller.start();
        t.controller.setListening(['th']);
        await flush();
        expect(captionStates(t.hub)).toEqual(['live', 'off']);
        expect(t.controller.snapshot()).toMatchObject({ state: 'off', error: 'no engine' });
      });

      it('WhenStartRejectsAfterSetListeningThenRejoined_ShouldSendOffAndNeverLiveAgain', async () => {
        let created = 0;
        const t = setup({
          createEngine: () => {
            created += 1;
            return Promise.resolve(
              created === 1
                ? goodEngine
                : { start: () => Promise.reject(new Error('start boom')), stop: goodEngine.stop },
            );
          },
        });
        await t.controller.start();
        t.controller.setListening(['th']);
        await flush();
        t.hub.fireRejoined();
        await flush();
        expect(captionStates(t.hub)).toEqual(['live', 'off']);
        expect(t.controller.snapshot()).toMatchObject({ state: 'off', error: 'start boom' });
      });

      it('WhenTheFirstStartRejects_ShouldNotSendLiveOnRejoin', async () => {
        const t = setup({
          createEngine: () =>
            Promise.resolve({
              start: () => Promise.reject(new Error('start boom')),
              stop: goodEngine.stop,
            }),
        });
        await t.controller.start();
        t.hub.fireRejoined();
        await flush();
        expect(captionStates(t.hub)).toEqual([]);
      });
    });

    it('WhenAQueuedSendIsAnsweredCaptionsNotLiveOnce_ShouldSendLiveAgainAndDeliverEverythingInOrder', async () => {
      const t = setup();
      await t.controller.start();
      t.engines[0].emit({ seq: 1, text: 'one' });
      t.controller.setListening(['th']);
      t.link.fail.push({ method: 'SendCaption', error: refusal('captions_not_live'), after: 0 });
      await flush();
      t.engines[1].emit({ seq: 1, text: 'two' });
      await flush();
      expect(captionStates(t.hub)).toEqual(['live', 'live', 'live']);
      expect(sentSegments(t.hub).map((x) => [x.text, x.seq])).toEqual([
        ['one', 1],
        ['one', 1],
        ['two', 2],
      ]);
      expect(t.controller.snapshot()).toMatchObject({ state: 'live', queued: 0 });
    });

    it('WhenAQueuedSendIsRefusedCaptionsNotLiveTwice_ShouldStopAndReport', async () => {
      const t = setup();
      await t.controller.start();
      t.engines[0].emit({ seq: 1, text: 'one' });
      t.controller.setListening(['th']);
      for (let i = 0; i < 2; i++)
        t.link.fail.push({ method: 'SendCaption', error: refusal('captions_not_live'), after: 0 });
      await flush();
      expect(captionStates(t.hub)).toEqual(['live', 'live', 'live']);
      expect(t.controller.snapshot()).toMatchObject({
        state: 'offline',
        queued: 1,
        error: 'captions_not_live',
      });
    });

    it('WhenASendFailsAfterDispose_ShouldNeitherQueueTheLineNorNotify', async () => {
      const t = setup();
      await t.controller.start();
      const gate = holdSend(t);
      t.engines[0].emit({ seq: 1, text: 'hi' });
      await flush();
      const listener = jest.fn();
      t.controller.subscribe(listener);
      t.controller.dispose();
      gate.fail(new Error('socket closed'));
      await flush();
      expect(listener).not.toHaveBeenCalled();
      expect(t.controller.snapshot().queued).toBe(0);
    });

    it('WhenCaptionsNotLiveSettlesAfterAPause_ShouldNotSendLiveOrRestoreLive', async () => {
      const t = setup();
      await t.controller.start();
      const gate = holdSend(t);
      t.engines[0].emit({ seq: 1, text: 'hi' });
      await flush();
      expect(calls(t.hub, 'SendCaption')).toHaveLength(1);
      void t.controller.pause();
      gate.fail(refusal('captions_not_live'));
      await flush();
      expect(t.controller.snapshot()).toMatchObject({
        state: 'paused',
        pausedBy: 'speaker',
        queued: 0,
      });
      expect(captionStates(t.hub)).toEqual(['live', 'paused:speaker']);
      expect(calls(t.hub, 'SendCaption')).toHaveLength(1);
    });

    it('WhenRejoinSettlesAfterAStop_ShouldStayOffWithNoError', async () => {
      const t = setup();
      const [held, gate] = deferred();
      t.hub.invoke = ((method: string, ...args: unknown[]) => {
        t.hub.invokes.push({ method, args });
        // Only the Live is refused; the Off that the stop sends is accepted.
        if ((args[1] as { state?: string }).state === 'off') return Promise.resolve({} as never);
        return Promise.reject(new Error('Not presenting'));
      }) as typeof t.hub.invoke;
      t.hub.rejoin = () => held;
      void t.controller.start();
      await flush();
      void t.controller.stop();
      gate.release();
      await flush();
      expect(t.controller.snapshot()).toMatchObject({ state: 'off', error: null });
    });

    it('WhenDeliveryIsSupersededBySetListeningMidSend_ShouldNotResendTheLine', async () => {
      const { t, gate } = await midSendDelivery();
      void t.controller.setListening(['en', 'th']);
      gate.release();
      await flush();
      expect(calls(t.hub, 'SendCaption')).toHaveLength(1);
      expect(t.controller.snapshot().queued).toBe(0);
      expect(t.controller.snapshot().state).not.toBe('paused');
    });

    it('WhenDisposedAndTheEngineFailsToStop_ShouldReportTheError', async () => {
      const t = setup({
        createEngine: () =>
          Promise.resolve({
            start: () => Promise.resolve(),
            stop: () => Promise.reject(new Error('stop boom')),
          }),
      });
      await t.controller.start();
      t.controller.dispose();
      await flush();
      expect(t.controller.snapshot().error).toBe('stop boom');
    });

    it('WhenTheMicCheckFailsOnControlGain_ShouldReportTheError', async () => {
      const t = setup({
        mic: {
          check: () => Promise.reject(new Error('mic boom')),
          request: () => Promise.resolve('denied'),
        },
      });
      t.controller.setControl({ mine: false, name: 'Sam', handedCaptions: false });
      t.controller.setControl({ mine: true, name: null, handedCaptions: true });
      await flush();
      expect(t.controller.snapshot().error).toBe('mic boom');
    });
  });
});

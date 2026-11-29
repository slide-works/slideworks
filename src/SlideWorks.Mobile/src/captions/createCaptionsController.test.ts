import { describe, expect, it, vi } from 'vitest';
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

function setup(over: Partial<CaptionsControllerDeps> = {}) {
  let clock = 1_000_000;
  const hub: FakeSpeakerHubLease = fakeSpeakerHubLease(7);
  hub.respond('SetCaptions', {});
  hub.respond('SendCaption', undefined);
  const models = fakeModelStore(
    [model('vad', 'vad', []), model('en', 'stt', ['en']), model('th', 'stt', ['th'])],
    [ready('vad', 'vad'), ready('en', 'stt'), ready('th', 'stt')],
  );
  const engines: { langs: string[]; stopped: boolean; emit: (l: Partial<HeardLine>) => void }[] =
    [];
  let appState: (s: string) => void = () => undefined;
  const controller = createCaptionsController({
    hub,
    deckId: () => 'deck1',
    models,
    createEngine: (_m, langs) => {
      const rec = {
        langs,
        stopped: false,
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
              heardAtMs: clock,
              sttMs: 5,
              modelId: 'en',
              ...l,
            });
          return Promise.resolve();
        },
        stop: () => {
          rec.stopped = true;
          return Promise.resolve();
        },
      };
      return Promise.resolve(engine);
    },
    mic: { check: () => Promise.resolve('granted'), request: () => Promise.resolve('granted') },
    onAppState: (l) => {
      appState = l;
      return () => undefined;
    },
    now: () => clock,
    ...over,
  });
  return {
    controller,
    hub,
    engines,
    advance: (ms: number) => void (clock += ms),
    clock: () => clock,
    appState: (s: string) => appState(s),
  };
}
const calls = (hub: FakeSpeakerHubLease, method: string) =>
  hub.invokes.filter((i) => i.method === method);
const flush = () => new Promise((r) => setImmediate(r));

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
    const request = vi.fn(() => Promise.resolve('granted' as const));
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
});

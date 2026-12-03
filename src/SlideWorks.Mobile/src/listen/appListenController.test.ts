import type { RelayedCaption } from '@slideworks/core/realtime/relayedEvent';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { createFakeLiveSpeech, type FakeLiveSpeech } from '../test-support/listen/FakeLiveSpeech';
import {
  fakeGuestConnection,
  type FakeGuestConnection,
} from '../test-support/listen/FakeGuestConnection';
import { createAppListenController, type AppListenController } from './appListenController';

const thVoice: NativeVoice = {
  id: 'th1',
  name: 'Kanya',
  locale: 'th-TH',
  quality: 'default',
  needsDownload: false,
  requiresNetwork: false,
};
const loud = { id: 'loudspeaker', kind: 'loudspeaker', name: 'Loudspeaker' } as const;

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

let clock = 0;
let fake: FakeLiveSpeech;
let conn: FakeGuestConnection;
let store: Map<string, string>;
let posts: AppToGuest[];
let c: AppListenController;

const kv = () => ({
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

async function make(language: string | null = 'th') {
  fake = createFakeLiveSpeech();
  fake.__test.state.voices = [thVoice];
  conn = fakeGuestConnection();
  conn.setView({ deckTitle: 'Deck', presenterName: 'Sam' } as never);
  store = new Map();
  posts = [];
  clock = 0;
  c = createAppListenController({
    connection: conn,
    liveSpeech: fake,
    kv: kv(),
    post: (m) => posts.push(m),
    now: () => (clock += 1000),
  });
  await settle();
  c.setLanguage(language);
  conn.emit({
    type: 'captionsState',
    state: 'live',
    pausedBy: null,
    listening: ['en'],
    speakerName: 'Sam',
  });
}

const line = (seq: number, over: Partial<RelayedCaption> = {}): RelayedCaption => ({
  type: 'caption',
  seq,
  kind: 'final',
  lang: 'th',
  from: 'en',
  text: `line ${seq}`,
  translated: true,
  slide: 1,
  ...over,
});

const setListeningCalls = () =>
  conn.calls.filter((x) => x.method === 'SetListening').map((x) => x.args[0]);

async function listening() {
  await c.start();
  await settle();
}

beforeEach(() => make());

describe('appListenController', () => {
  it('appListenController_WhenTranslatedLineArrives_ShouldEnqueueWithLocaleAndVoice', async () => {
    await listening();
    conn.emit(line(1));
    expect(fake.__test.state.enqueued).toHaveLength(1);
    expect(fake.__test.state.enqueued[0]!.line).toMatchObject({
      text: 'line 1',
      locale: 'th-TH',
      voiceId: 'th1',
      rate: 1,
    });
    expect(c.getState().readingSeq).toBe(1);
  });

  it('appListenController_WhenLineSpokenInGuestLanguage_ShouldNotEnqueue', async () => {
    await listening();
    conn.emit(line(1, { from: 'th' }));
    conn.emit(line(2, { lang: 'en' }));
    conn.emit(line(3, { translated: false }));
    conn.emit(line(4, { kind: 'partial' }));
    expect(fake.__test.state.enqueued).toHaveLength(0);
  });

  it('appListenController_WhenMoreThanThreeWait_ShouldReplaceQueuedAndCountSkipped', async () => {
    await listening();
    for (let i = 1; i <= 6; i++) conn.emit(line(i));
    expect(c.getState().readingSeq).toBe(1);
    fake.__test.finishCurrent();
    const last = fake.__test.state.enqueued.at(-1)!;
    expect(last.line.text).toBe('line 6');
    expect(last.replaceQueued).toBe(true);
    expect(c.getState().skipped).toBe(4);
    expect(c.getState().skippedAt).not.toBeNull();
  });

  it('appListenController_WhenJumpToLiveFromLockScreen_ShouldClearMirrorAndEnqueueNewestWithReplace', async () => {
    await listening();
    for (let i = 1; i <= 3; i++) conn.emit(line(i));
    fake.__test.emit('remoteCommand', { command: 'jumpToLive' });
    const last = fake.__test.state.enqueued.at(-1)!;
    expect(last.line.text).toBe('line 3');
    expect(last.replaceQueued).toBe(true);
    expect(c.getState().nextSeq).toBeNull();
  });

  it('appListenController_WhenHeadphonesOut_ShouldPauseAndOfferOutputsLeft', async () => {
    await listening();
    fake.__test.emit('headphonesOut', { output: 'Buds', outputsLeft: [loud] });
    expect(c.getState()).toMatchObject({
      status: 'pausedHeadphones',
      lastOutput: 'Buds',
      outputs: [loud],
    });
    expect(setListeningCalls().at(-1)).toBe(false);
  });

  it('appListenController_WhenLoudspeakerChosen_ShouldNeverPauseOnHeadphonesOut', async () => {
    await c.choose({ playsOn: { kind: 'loudspeaker' } });
    await listening();
    fake.__test.emit('headphonesOut', { output: 'Buds', outputsLeft: [loud] });
    expect(c.getState().status).toBe('listening');
  });

  it('appListenController_WhenStartRejects_ShouldSetCouldntStart', async () => {
    fake.__test.state.failNextStart = 'session_failed';
    await listening();
    expect(c.getState()).toMatchObject({ status: 'off', error: 'couldntStart' });
    expect(setListeningCalls()).toEqual([]);
  });

  it('appListenController_WhenPlaysOnUnavailable_ShouldKeepPreviousAndFlagRefused', async () => {
    await listening();
    fake.__test.state.playsOnResult = 'unavailable';
    await c.choose({ playsOn: { kind: 'headphones', id: 'x', name: 'X' } });
    expect(c.getState()).toMatchObject({
      playsOn: { kind: 'automatic' },
      playsOnRefused: 'unavailable',
    });
  });

  it('appListenController_WhenEarpieceNeedsPermission_ShouldKeepPreviousChoice', async () => {
    await listening();
    await c.choose({ playsOn: { kind: 'loudspeaker' } });
    expect(c.getState().playsOn).toEqual({ kind: 'loudspeaker' });
    fake.__test.state.playsOnResult = 'needsPermission';
    fake.__test.state.earpiece = 'undetermined';
    await c.choose({ playsOn: { kind: 'earpiece' } });
    expect(c.getState()).toMatchObject({
      playsOn: { kind: 'loudspeaker' },
      pendingOutput: { kind: 'earpiece' },
      earpiece: 'undetermined',
    });
  });

  it('appListenController_WhenPlaysOnNeedsPermission_ShouldKeepRequestAsPendingOutput', async () => {
    await listening();
    fake.__test.state.playsOnResult = 'needsPermission';
    fake.__test.state.earpiece = 'undetermined';
    await c.choose({ playsOn: { kind: 'earpiece' } });
    expect(c.getState().pendingOutput).toEqual({ kind: 'earpiece' });
  });

  it('appListenController_WhenPermissionGranted_ShouldApplyPendingOutput', async () => {
    await listening();
    fake.__test.state.playsOnResult = 'needsPermission';
    fake.__test.state.earpiece = 'undetermined';
    await c.choose({ playsOn: { kind: 'earpiece' } });
    fake.__test.state.playsOnResult = 'ok';
    await c.askEarpiece();
    expect(c.getState()).toMatchObject({
      earpiece: 'granted',
      pendingOutput: null,
      playsOn: { kind: 'earpiece' },
    });
    expect(fake.__test.state.playsOn).toEqual({ kind: 'earpiece' });
  });

  it('appListenController_WhenPermissionDenied_ShouldDropPendingOutput', async () => {
    await listening();
    fake.__test.state.playsOnResult = 'needsPermission';
    fake.__test.state.earpiece = 'undetermined';
    fake.__test.state.earpieceAnswer = 'denied';
    await c.choose({ playsOn: { kind: 'earpiece' } });
    await c.askEarpiece();
    expect(c.getState()).toMatchObject({
      earpiece: 'denied',
      pendingOutput: null,
      playsOn: { kind: 'automatic' },
    });
  });

  it('appListenController_WhenChoosingBeforeSession_ShouldStoreAndApplyAfterStartSession', async () => {
    await c.choose({ playsOn: { kind: 'loudspeaker' } });
    expect(fake.__test.state.calls).not.toContain('setPlaysOn');
    await listening();
    const calls = fake.__test.state.calls;
    expect(calls.indexOf('setPlaysOn')).toBeGreaterThan(calls.indexOf('startSession'));
    expect(fake.__test.state.playsOn).toEqual({ kind: 'loudspeaker' });
  });

  it('appListenController_WhenJoined_ShouldSetNowPlayingFromJoinView', async () => {
    await listening();
    expect(fake.__test.state.nowPlaying).toEqual({
      title: 'Deck',
      artist: 'Sam · ไทย · LIVE',
      artworkUri: null,
    });
    conn.setView({ deckTitle: 'Other', presenterName: 'Sam' } as never);
    conn.setStatus('live');
    expect(fake.__test.state.nowPlaying?.title).toBe('Other');
  });

  it('appListenController_WhenLanguageChanges_ShouldClearQueueAndPickVoice', async () => {
    fake.__test.state.voices = [thVoice, { ...thVoice, id: 'id1', locale: 'id-ID' }];
    await c.open();
    await settle();
    await listening();
    conn.emit(line(1));
    conn.emit(line(2));
    c.setLanguage('id');
    expect(c.getState()).toMatchObject({ nextSeq: null, readingSeq: null, voice: { id: 'id1' } });
    expect(fake.__test.state.queued).toEqual([]);
    expect(c.getState().status).toBe('listening');
    conn.emit(line(3, { lang: 'id' }));
    expect(fake.__test.state.enqueued.at(-1)!.line).toMatchObject({
      locale: 'id-ID',
      voiceId: 'id1',
    });
  });

  it('appListenController_WhenInterruptedWithShouldResume_ShouldResumeFromNewest', async () => {
    await listening();
    conn.emit(line(1));
    fake.__test.emit('interruption', { type: 'began', shouldResume: false });
    expect(c.getState().status).toBe('paused');
    for (let i = 2; i <= 4; i++) conn.emit(line(i));
    fake.__test.emit('interruption', { type: 'ended', shouldResume: true });
    expect(c.getState().status).toBe('listening');
    expect(fake.__test.state.enqueued.at(-1)!.line.text).toBe('line 4');
    expect(fake.__test.state.enqueued.at(-1)!.replaceQueued).toBe(true);
  });

  it('appListenController_WhenInterruptedWithOneLineWaiting_ShouldPlayItAfterResume', async () => {
    await listening();
    conn.emit(line(1));
    fake.__test.emit('interruption', { type: 'began', shouldResume: false });
    // The real module drops the line it was reading when the session is interrupted.
    fake.__test.state.current = null;
    conn.emit(line(2));
    fake.__test.emit('interruption', { type: 'ended', shouldResume: true });
    expect(fake.__test.state.enqueued.at(-1)).toMatchObject({
      line: { text: 'line 2' },
      replaceQueued: true,
    });
    expect(c.getState().readingSeq).toBe(2);
  });

  it('appListenController_WhenJumpToLiveWhileNewestIsReading_ShouldEnqueueItAgain', async () => {
    await listening();
    conn.emit(line(1));
    fake.jumpToLive();
    expect(fake.__test.state.enqueued).toHaveLength(2);
    expect(fake.__test.state.enqueued.at(-1)).toMatchObject({
      line: { text: 'line 1' },
      replaceQueued: true,
    });
    expect(c.getState().readingSeq).toBe(1);
  });

  it('appListenController_WhenSelectedVoiceDisappearsWhileListening_ShouldGoToNoVoice', async () => {
    await listening();
    fake.__test.state.voices = [];
    fake.__test.emit('voicesChanged', {});
    await settle();
    expect(c.getState()).toMatchObject({ status: 'noVoice', voice: null });
    expect(fake.__test.state.active).toBe(false);
    expect(setListeningCalls().at(-1)).toBe(false);
  });

  it('appListenController_WhenStartedBeforeJoinView_ShouldRefuseAndNotStartSession', async () => {
    conn.setView(null);
    await c.start();
    expect(c.getState()).toMatchObject({ status: 'off', error: 'couldntStart' });
    expect(fake.__test.state.calls).not.toContain('startSession');
    expect(setListeningCalls()).toEqual([]);
  });

  it('appListenController_WhenDisposedWhileListening_ShouldSendSetListeningFalse', async () => {
    await listening();
    c.dispose();
    expect(setListeningCalls()).toEqual([true, false]);
    expect(fake.__test.state.calls).toContain('endSession');
  });

  it('appListenController_WhenDisposedWhilePaused_ShouldSendSetListeningFalse', async () => {
    await listening();
    c.pause();
    const before = setListeningCalls().length;
    c.dispose();
    expect(setListeningCalls().length).toBe(before + 1);
    expect(setListeningCalls().at(-1)).toBe(false);
  });

  it('appListenController_WhenStoredOutputNeedsPermissionAtStart_ShouldKeepPlaysOnAndSetPending', async () => {
    await c.choose({ playsOn: { kind: 'loudspeaker' } });
    fake.__test.state.playsOnResult = 'needsPermission';
    fake.__test.state.earpiece = 'undetermined';
    await listening();
    expect(c.getState()).toMatchObject({
      playsOn: { kind: 'loudspeaker' },
      pendingOutput: { kind: 'loudspeaker' },
    });
  });

  it('appListenController_WhenStoredOutputUnavailableAtStart_ShouldKeepPlaysOnAndFlagRefused', async () => {
    await c.choose({ playsOn: { kind: 'loudspeaker' } });
    fake.__test.state.playsOnResult = 'unavailable';
    await listening();
    expect(c.getState()).toMatchObject({
      playsOn: { kind: 'loudspeaker' },
      playsOnRefused: 'unavailable',
    });
  });

  it('appListenController_WhenUtteranceError_ShouldGoToNextLine', async () => {
    await listening();
    conn.emit(line(1));
    conn.emit(line(2));
    fake.__test.failCurrent('synthesis_failed');
    expect(fake.__test.state.enqueued.map((e) => e.line.text)).toEqual(['line 1', 'line 2']);
    expect(c.getState().readingSeq).toBe(2);
  });

  it('appListenController_WhenRemotePauseThenPlay_ShouldPauseThenResume', async () => {
    await listening();
    fake.__test.emit('remoteCommand', { command: 'pause' });
    expect(c.getState().status).toBe('paused');
    expect(fake.__test.state.paused).toBe(true);
    fake.__test.emit('remoteCommand', { command: 'play' });
    expect(c.getState().status).toBe('listening');
    expect(setListeningCalls()).toEqual([true, false, true]);
  });

  it('appListenController_WhenSessionEnded_ShouldOfferResume', async () => {
    await listening();
    fake.__test.emit('sessionEnded', { reason: 'pausedTooLong' });
    expect(c.getState().status).toBe('paused');
    c.resume();
    await settle();
    expect(c.getState().status).toBe('listening');
    expect(fake.__test.state.calls.filter((x) => x === 'startSession')).toHaveLength(2);
  });

  it('appListenController_WhenReconnected_ShouldKeepListening', async () => {
    await listening();
    conn.setStatus('reconnecting');
    conn.setStatus('live');
    conn.emit(line(1));
    expect(c.getState().status).toBe('listening');
    expect(setListeningCalls()).toEqual([true]);
    expect(fake.__test.state.enqueued).toHaveLength(1);
  });

  it('appListenController_WhenEventForOldLine_ShouldIgnoreIt', async () => {
    await listening();
    conn.emit(line(1));
    conn.emit(line(2));
    fake.__test.emit('utteranceDone', { id: 'stale' });
    fake.__test.emit('utteranceError', { id: 'stale', code: 'synthesis_failed' });
    expect(c.getState().readingSeq).toBe(1);
    expect(fake.__test.state.enqueued).toHaveLength(1);
  });

  for (const code of ['no_guest', 'too_many_attempts', 'no_session', 'not_joined']) {
    const name = code
      .split('_')
      .map((w) => w[0]!.toUpperCase() + w.slice(1))
      .join('')
      .replace('NoGuest', 'NoGuest');
    it(`appListenController_WhenSetListeningRefused${name}_ShouldKeepSpeaking`, async () => {
      conn.setListening = () => Promise.reject(new Error(code));
      await listening();
      conn.emit(line(1));
      expect(c.getState().status).toBe('listening');
      expect(fake.__test.state.enqueued).toHaveLength(1);
    });
  }

  it('appListenController_WhenStatusChanges_ShouldPostListenStateThroughSink', async () => {
    await listening();
    conn.emit(line(1));
    expect(posts.at(-1)).toMatchObject({ type: 'listenState', status: 'listening', readingSeq: 1 });
    c.pause();
    expect(posts.at(-1)).toMatchObject({ status: 'paused' });
    const count = posts.length;
    c.pause();
    expect(posts).toHaveLength(count);
  });

  it('appListenController_WhenListeningStarts_ShouldCallSetListeningOnConnection', async () => {
    await listening();
    expect(setListeningCalls()).toEqual([true]);
    c.stop();
    expect(setListeningCalls()).toEqual([true, false]);
    expect(c.getState().status).toBe('off');
    expect(fake.__test.state.active).toBe(false);
  });

  it('appListenController_WhenNoVoiceForLanguage_ShouldBeNoVoice', async () => {
    await make('id');
    await settle();
    expect(c.getState().status).toBe('noVoice');
    await c.start();
    expect(c.getState().error).toBe('couldntStart');
    expect(fake.__test.state.calls).not.toContain('startSession');
  });
});

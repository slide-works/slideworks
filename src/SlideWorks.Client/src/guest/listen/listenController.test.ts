import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChoiceStore } from '@slideworks/core/liveSpeech/listenChoices';
import type { CaptionLine } from '../../captions/types';
import { FakeScreenLock } from '../../test-support/listen/FakeScreenLock';
import { FakeSpeechEngine } from '../../test-support/listen/FakeSpeechEngine';
import {
  CANCEL_SETTLE_MS,
  createListenController,
  type ListenController,
  type ListenHost,
} from './listenController';
import type { WebVoice } from './types';

const THAI: WebVoice = { id: 'th1', name: 'Kanya', lang: 'th-TH', local: true };

const line = (seq: number, patch: Partial<CaptionLine> = {}): CaptionLine => ({
  type: 'caption',
  seq,
  kind: 'final',
  lang: 'th',
  from: 'en',
  text: `line ${seq}`,
  translated: true,
  slide: 0,
  revision: 0,
  ...patch,
});

function setup() {
  const engine = new FakeSpeechEngine();
  engine.voiceList = [THAI];
  const lock = new FakeScreenLock();
  const sent: boolean[] = [];
  const hub = { refuse: null as string | null };
  const memory = new Map<string, string>();
  const store: ChoiceStore = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => void memory.set(k, v),
  };
  const page = { hidden: false, visibility: new Set<() => void>(), pointer: new Set<() => void>() };
  const host: ListenHost = {
    isHidden: () => page.hidden,
    onVisibility: (cb) => (page.visibility.add(cb), () => void page.visibility.delete(cb)),
    onPointerDown: (cb) => (page.pointer.add(cb), () => void page.pointer.delete(cb)),
  };
  const controller = createListenController({
    engine,
    screenLock: lock,
    store,
    host,
    now: () => 1234,
  });
  controller.setHub((listening) => {
    sent.push(listening);
    return hub.refuse === null ? Promise.resolve() : Promise.reject(new Error(hub.refuse));
  });
  const detach = controller.attach();
  controller.setLanguage('th');
  const hidePage = (hidden: boolean) => {
    page.hidden = hidden;
    page.visibility.forEach((cb) => cb());
  };
  const startListening = async (c: ListenController = controller) => {
    c.open();
    await vi.advanceTimersByTimeAsync(0);
    c.start({ voiceId: 'th1', rate: 1, zhHant: null });
  };
  return { engine, lock, sent, hub, controller, detach, hidePage, page, startListening, store };
}

const last = (engine: FakeSpeechEngine) => engine.spoken.at(-1)!;
const finish = (engine: FakeSpeechEngine) => {
  const u = last(engine);
  u.on.start();
  u.on.end();
};

describe('listenController', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('listenController_WhenTranslatedFinalArrives_ShouldSpeakItWithLangAndVoice', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    expect(last(t.engine).utterance).toMatchObject({
      text: 'line 1',
      lang: 'th-TH',
      voiceId: 'th1',
      rate: 1,
    });
    expect(t.controller.getState()).toMatchObject({ status: 'listening', readingSeq: 1 });
  });

  it('listenController_WhenNoVoiceChosen_ShouldPickByLocale', async () => {
    const t = setup();
    t.controller.open();
    await vi.advanceTimersByTimeAsync(0);
    t.controller.start({ voiceId: null, rate: 1, zhHant: null });
    t.controller.hear(line(1));
    expect(last(t.engine).utterance).toMatchObject({ lang: 'th-TH', voiceId: 'th1' });
  });

  it('listenController_WhenLineSpokenInGuestLanguage_ShouldSkipIt', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1, { from: 'th' }));
    t.controller.hear(line(2, { translated: false }));
    t.controller.hear(line(3, { kind: 'partial' }));
    t.controller.hear(line(4, { lang: 'ja' }));
    expect(t.engine.spoken).toHaveLength(0);
  });

  it('listenController_WhenFourLinesWait_ShouldJumpToNewestAndCountSkipped', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    for (const seq of [2, 3, 4, 5]) t.controller.hear(line(seq));
    finish(t.engine);
    expect(last(t.engine).utterance.text).toBe('line 5');
    expect(t.controller.getState()).toMatchObject({ skipped: 3, skippedAt: 1234, readingSeq: 5 });
  });

  it('listenController_WhenThreeLinesWait_ShouldReadThemInOrder', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    for (const seq of [2, 3, 4]) t.controller.hear(line(seq));
    finish(t.engine);
    expect(last(t.engine).utterance.text).toBe('line 2');
    expect(t.controller.getState().skipped).toBe(0);
  });

  it('listenController_WhenLineHasChunks_ShouldSpeakThemAsOneLine', async () => {
    const t = setup();
    await t.startListening();
    const long = `${'a'.repeat(150)}. ${'b'.repeat(150)}.`;
    t.controller.hear(line(1, { text: long }));
    t.controller.hear(line(2));
    finish(t.engine);
    expect(t.engine.spoken).toHaveLength(2);
    expect(t.controller.getState().readingSeq).toBe(1);
    finish(t.engine);
    expect(last(t.engine).utterance.text).toBe('line 2');
  });

  it('listenController_WhenPageHidden_ShouldCancelAndOfferResume', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.hear(line(2));
    t.hidePage(true);
    expect(t.engine.cancelled).toBeGreaterThan(0);
    expect(t.controller.getState().status).toBe('resumable');
    expect(t.sent).toEqual([true, false]);
    t.controller.hear(line(3));
    t.hidePage(false);
    t.controller.resume();
    expect(t.controller.getState().status).toBe('listening');
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    expect(last(t.engine).utterance.text).toBe('line 3');
    expect(t.sent).toEqual([true, false, true]);
  });

  it('listenController_WhenFirstLineVoiceUnavailable_ShouldShowNoVoice', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    last(t.engine).on.fail('noVoice');
    expect(t.controller.getState().status).toBe('noVoice');
    expect(t.sent).toEqual([true, false]);
    expect(t.lock.releases).toBe(1);
  });

  it('listenController_WhenFirstLineStartsThenFailsNoVoice_ShouldShowNoVoice', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    last(t.engine).on.start();
    last(t.engine).on.fail('noVoice');
    expect(t.controller.getState().status).toBe('noVoice');
  });

  it('listenController_WhenLaterLineVoiceUnavailable_ShouldSkipThatLine', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    finish(t.engine);
    t.controller.hear(line(2));
    last(t.engine).on.fail('noVoice');
    t.controller.hear(line(3));
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    expect(t.controller.getState().status).toBe('listening');
    expect(last(t.engine).utterance.text).toBe('line 3');
  });

  it('listenController_WhenNotAllowed_ShouldOfferResume', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    last(t.engine).on.fail('notAllowed');
    expect(t.controller.getState()).toMatchObject({ status: 'resumable', nextSeq: 1 });
  });

  it('listenController_WhenTwoNoStartsInARow_ShouldOfferResume', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    last(t.engine).on.fail('other');
    expect(t.controller.getState().status).toBe('listening');
    t.controller.hear(line(2));
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    last(t.engine).on.fail('other');
    expect(t.controller.getState().status).toBe('resumable');
  });

  it('listenController_WhenStopped_ShouldSendSetListeningFalseAndClearQueue', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.hear(line(2));
    t.controller.stop();
    expect(t.sent).toEqual([true, false]);
    expect(t.controller.getState()).toMatchObject({ status: 'off', readingSeq: null });
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS * 2);
    expect(t.engine.spoken).toHaveLength(1);
  });

  it('listenController_WhenReconnected_ShouldSendSetListeningAgain', async () => {
    const t = setup();
    t.controller.setAudienceStatus('live');
    await t.startListening();
    t.controller.setAudienceStatus('reconnecting');
    t.controller.setAudienceStatus('live');
    expect(t.sent).toEqual([true, true]);
  });

  it('listenController_WhenReconnectedWhileSpeaking_ShouldKeepSpeaking', async () => {
    const t = setup();
    t.controller.setAudienceStatus('live');
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.setAudienceStatus('reconnecting');
    t.controller.setAudienceStatus('live');
    finish(t.engine);
    t.controller.hear(line(2));
    expect(last(t.engine).utterance.text).toBe('line 2');
  });

  it('listenController_WhenNotListening_ShouldNotSendOnReconnect', () => {
    const t = setup();
    t.controller.setAudienceStatus('live');
    t.controller.setAudienceStatus('reconnecting');
    t.controller.setAudienceStatus('live');
    expect(t.sent).toEqual([]);
  });

  it('listenController_WhenStartTapped_ShouldUnlockAndHoldBeforeAnyAwait', () => {
    const t = setup();
    t.controller.start({ voiceId: null, rate: 1, zhHant: null });
    expect(t.engine.unlocked).toBe(1);
    expect(t.lock.holds).toBe(1);
  });

  it('listenController_WhenResumeTapped_ShouldUnlockAndHoldBeforeAnyAwait', async () => {
    const t = setup();
    await t.startListening();
    t.hidePage(true);
    t.hidePage(false);
    const unlocked = t.engine.unlocked;
    const holds = t.lock.holds;
    t.controller.resume();
    expect(t.engine.unlocked).toBe(unlocked + 1);
    expect(t.lock.holds).toBe(holds + 1);
  });

  it('listenController_WhenStartTappedTwice_ShouldStartOnce', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.start({ voiceId: 'th1', rate: 1, zhHant: null });
    expect(t.sent).toEqual([true]);
    expect(t.engine.spoken).toHaveLength(1);
    expect(t.controller.getState().readingSeq).toBe(1);
  });

  it('listenController_WhenStarted_ShouldRememberChoicesThroughTheStore', async () => {
    const t = setup();
    t.controller.start({ voiceId: 'th1', rate: 1.25, zhHant: null });
    expect(t.store.getItem('sw.listen.voice.th')).toBe('th1');
    expect(t.store.getItem('sw.listen.rate')).not.toBeNull();
  });

  it('listenController_WhenLandscapeCaptionsShown_ShouldHoldWithoutATap', () => {
    const t = setup();
    t.controller.setLandscapeCaptions(true);
    expect(t.lock.holds).toBe(1);
    expect(t.engine.unlocked).toBe(0);
  });

  it('listenController_WhenHoldRefused_ShouldRetryOnNextPointerDown', async () => {
    const t = setup();
    t.lock.answer = 'refused';
    t.controller.setLandscapeCaptions(true);
    await vi.advanceTimersByTimeAsync(0);
    t.lock.answer = 'held';
    t.page.pointer.forEach((cb) => cb());
    expect(t.lock.holds).toBe(2);
    await vi.advanceTimersByTimeAsync(0);
    t.page.pointer.forEach((cb) => cb());
    expect(t.lock.holds).toBe(2);
  });

  it('listenController_WhenVisibleAgain_ShouldHoldAgain', () => {
    const t = setup();
    t.controller.setLandscapeCaptions(true);
    t.hidePage(true);
    t.hidePage(false);
    expect(t.lock.holds).toBe(2);
  });

  it('listenController_WhenLockLost_ShouldHoldAgain', () => {
    const t = setup();
    t.controller.setLandscapeCaptions(true);
    t.lock.lose();
    expect(t.lock.holds).toBe(2);
  });

  it('listenController_WhenLastReasonEnds_ShouldReleaseOnce', async () => {
    const t = setup();
    await t.startListening();
    t.controller.setLandscapeCaptions(true);
    t.controller.stop();
    expect(t.lock.releases).toBe(0);
    t.controller.setLandscapeCaptions(false);
    t.controller.setLandscapeCaptions(false);
    expect(t.lock.releases).toBe(1);
  });

  it.each([
    ['NoGuest', 'no_guest'],
    ['TooManyAttempts', 'too_many_attempts'],
    ['NoSession', 'no_session'],
    ['NotJoined', 'not_joined'],
  ])(
    'listenController_WhenSetListeningRefused%s_ShouldKeepSpeakingAndSendAgainOnRejoin',
    async (_name, code) => {
      const t = setup();
      t.hub.refuse = `HubException: ${code}`;
      t.controller.setAudienceStatus('live');
      await t.startListening();
      t.controller.hear(line(1));
      await vi.advanceTimersByTimeAsync(0);
      expect(t.controller.getState().status).toBe('listening');
      finish(t.engine);
      t.controller.hear(line(2));
      expect(last(t.engine).utterance.text).toBe('line 2');
      t.hub.refuse = null;
      t.controller.setAudienceStatus('reconnecting');
      t.controller.setAudienceStatus('live');
      expect(t.sent).toEqual([true, true]);
    },
  );

  it('listenController_WhenLanguageSwitchesMidUtterance_ShouldCancelRefilterAndSendAgain', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.hear(line(2));
    t.controller.setLanguage('ja');
    expect(t.engine.cancelled).toBeGreaterThan(0);
    expect(t.sent).toEqual([true, true]);
    t.controller.hear(line(3)); // still Thai: filtered out
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    expect(t.engine.spoken).toHaveLength(1);
    t.controller.hear(line(4, { lang: 'ja' }));
    expect(last(t.engine).utterance).toMatchObject({ text: 'line 4', lang: 'ja', voiceId: null });
  });

  it('listenController_WhenLanguageBecomesNone_ShouldStop', async () => {
    const t = setup();
    await t.startListening();
    t.controller.setLanguage(null);
    expect(t.controller.getState().status).toBe('off');
    expect(t.sent).toEqual([true, false]);
  });

  it('listenController_WhenRevisionOfLineBeingRead_ShouldNotReadItAgain', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.hear(line(1, { revision: 1, text: 'fixed' }));
    finish(t.engine);
    t.controller.hear(line(1, { revision: 2 }));
    expect(t.engine.spoken).toHaveLength(1);
  });

  it('listenController_WhenRevisionOfWaitingLine_ShouldReplaceIt', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.hear(line(2));
    t.controller.hear(line(2, { revision: 1, text: 'fixed' }));
    finish(t.engine);
    expect(last(t.engine).utterance.text).toBe('fixed');
  });

  it('listenController_WhenEventFromCancelledUtteranceArrives_ShouldBeIgnored', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    const old = last(t.engine);
    t.hidePage(true);
    t.hidePage(false);
    t.controller.resume();
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    expect(t.engine.spoken).toHaveLength(2);
    old.on.end();
    old.on.fail('other');
    // The kept line is still the one being read: the dead utterance's events changed nothing.
    expect(t.controller.getState()).toMatchObject({ status: 'listening', readingSeq: 1 });
    expect(t.engine.spoken).toHaveLength(2);
  });

  it('listenController_WhenSpeechStopped_ShouldWaitForCancelToSettleBeforeNextSpeak', async () => {
    const t = setup();
    await t.startListening();
    t.controller.hear(line(1));
    t.controller.setLanguage('th');
    last(t.engine).on.fail('other');
    t.controller.hear(line(2));
    expect(t.engine.spoken).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(CANCEL_SETTLE_MS);
    expect(last(t.engine).utterance.text).toBe('line 2');
  });

  it('listenController_WhenOpened_ShouldCheckVoicesEachTime', async () => {
    const t = setup();
    t.controller.open();
    expect(t.controller.getState().voices).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.controller.getState()).toMatchObject({ sheetOpen: true, voices: [THAI] });
    t.controller.closeSheet();
    t.controller.open();
    expect(t.engine.voicesCalls).toBe(2);
  });

  it('listenController_WhenDetachedWhileListening_ShouldSendSetListeningFalse', async () => {
    const t = setup();
    await t.startListening();
    t.detach();
    expect(t.sent).toEqual([true, false]);
    expect(t.controller.getState().status).toBe('off');
  });

  it('listenController_WhenDetached_ShouldCancelAndRelease', async () => {
    const t = setup();
    await t.startListening();
    t.detach();
    expect(t.lock.releases).toBe(1);
    expect(t.page.visibility.size).toBe(0);
  });
});

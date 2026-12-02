import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AudienceEvent } from '../guest/audienceEvents';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import {
  EMPTY_CAPTION_FEED,
  reduceCaptions,
  useCaptionFeed,
  type CaptionFeed,
  type CaptionSource,
} from './captionFeed';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const run = (events: AudienceEvent[], from: CaptionFeed = EMPTY_CAPTION_FEED) =>
  events.reduce(reduceCaptions, from);

describe('reduceCaptions', () => {
  it('reduceCaptions_WhenFinalArrives_ShouldReplacePartialWithSameSeq', () => {
    const partial = captionLine('partial', { seq: 7 });
    const final = captionLine('finalTranslated', { seq: 7 });
    const feed = run([partial, final]);
    expect(feed.partial).toBeNull();
    expect(feed.lines).toEqual([final]);
  });

  it('keeps a newer partial when an older final arrives', () => {
    const partial = captionLine('partial', { seq: 9 });
    const feed = run([partial, captionLine('finalTranslated', { seq: 8 })]);
    expect(feed.partial).toEqual(partial);
  });

  it('replaces the partial with the next partial', () => {
    const next = captionLine('partial', { seq: 7, text: 'So the first thing to slice is the' });
    expect(run([captionLine('partial'), next]).partial).toEqual(next);
  });

  it('reduceCaptions_WhenThirdFinal_ShouldKeepLastTwo', () => {
    const finals = [1, 2, 3].map((seq) => captionLine('finalTranslated', { seq }));
    expect(run(finals).lines.map((line) => line.seq)).toEqual([2, 3]);
  });

  it('shows a repeated final once', () => {
    const final = captionLine('finalTranslated', { seq: 4 });
    expect(run([final, final]).lines).toEqual([final]);
  });

  it('drops a partial whose seq is not above the last final', () => {
    const final = captionLine('finalTranslated', { seq: 5 });
    const feed = run([
      final,
      captionLine('partial', { seq: 5 }),
      captionLine('partial', { seq: 4 }),
    ]);
    expect(feed.partial).toBeNull();
    expect(feed.lines).toEqual([final]);
    expect(run([captionLine('partial', { seq: 6 })], feed).partial?.seq).toBe(6);
  });

  it('ignores a final older than the newest kept final', () => {
    const feed = run([2, 3, 1].map((seq) => captionLine('finalTranslated', { seq })));
    expect(feed.lines.map((line) => line.seq)).toEqual([2, 3]);
  });

  it('reduceCaptions_WhenFinalRepeatsAtSameRevision_ShouldIgnoreIt', () => {
    const first = captionLine('finalTranslated', { seq: 3, text: 'first' });
    const again = captionLine('finalTranslated', { seq: 3, text: 'again' });
    const feed = run([captionLine('finalTranslated', { seq: 2 }), first, again]);
    expect(feed.lines.map((line) => line.text)).toEqual([
      captionLine('finalTranslated', { seq: 2 }).text,
      'first',
    ]);
  });

  it('reduceCaptions_WhenHigherRevisionOfOlderShownLine_ShouldReplaceItInPlace', () => {
    const feed = run([
      captionLine('finalTranslated', { seq: 2, text: 'old two' }),
      captionLine('finalTranslated', { seq: 3, text: 'three' }),
      captionLine('finalTranslated', { seq: 2, text: 'new two', revision: 1 }),
    ]);
    expect(feed.lines.map((line) => [line.seq, line.text])).toEqual([
      [2, 'new two'],
      [3, 'three'],
    ]);
  });

  it('reduceCaptions_WhenRevisionIsLowerOrEqual_ShouldKeepTheShownLine', () => {
    const shown = captionLine('finalTranslated', { seq: 2, text: 'shown', revision: 2 });
    const feed = run([
      shown,
      captionLine('finalTranslated', { seq: 2, text: 'equal', revision: 2 }),
      captionLine('finalTranslated', { seq: 2, text: 'lower', revision: 1 }),
    ]);
    expect(feed.lines).toEqual([shown]);
  });

  it('reduceCaptions_WhenOlderCatchUpFollowsNewerLiveLine_ShouldFillInAtItsSeq', () => {
    const feed = run([
      captionLine('finalTranslated', { seq: 5 }),
      captionLine('finalTranslated', { seq: 4 }),
    ]);
    expect(feed.lines.map((line) => line.seq)).toEqual([4, 5]);
  });

  it('reduceCaptions_WhenRevisionOfLineThatScrolledOff_ShouldNotBringItBack', () => {
    const feed = run(
      [1, 2, 3]
        .map((seq) => captionLine('finalTranslated', { seq }))
        .concat(captionLine('finalTranslated', { seq: 1, revision: 1 })),
    );
    expect(feed.lines.map((line) => line.seq)).toEqual([2, 3]);
  });

  it('reduceCaptions_WhenCaptionsStateOff_ShouldClearLines', () => {
    const live = run([captionLine('finalTranslated'), captionLine('partial', { seq: 8 })]);
    const off = captionsState('pausedLeftApp', { state: 'off', pausedBy: null, speakerName: null });
    expect(reduceCaptions(live, off)).toEqual({ state: off, lines: [], partial: null });
  });

  it('keeps the lines when the room pauses or reconnects', () => {
    const live = run([captionLine('finalTranslated')]);
    const paused = reduceCaptions(live, captionsState('pausedHandedOver'));
    expect(paused.lines).toEqual(live.lines);
    expect(paused.state?.pausedBy).toBe('handedOver');
  });

  it('leaves the feed alone for an event that is not a caption', () => {
    const feed = run([captionLine('finalTranslated')]);
    expect(reduceCaptions(feed, { type: 'audienceEnded' })).toBe(feed);
  });
});

describe('useCaptionFeed', () => {
  let root: Root;
  let feed: CaptionFeed;
  const handlers = new Set<(event: AudienceEvent) => void>();
  const source = (latestState: CaptionSource['latestState']): CaptionSource => ({
    latestState,
    subscribe: (handler) => {
      handlers.add(handler);
      return () => void handlers.delete(handler);
    },
  });
  const mount = async (latestState: CaptionSource['latestState']) => {
    const s = source(latestState);
    function Probe() {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe)));
  };

  beforeEach(() => {
    handlers.clear();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => act(() => root.unmount()));

  it('useCaptionFeed_WhenLatestStateSet_ShouldStartWithIt', async () => {
    const state = captionsState('pausedLeftApp');
    await mount(state);
    expect(feed).toEqual({ state, lines: [], partial: null });
  });

  it('useCaptionFeed_WhenLatestLinesSet_ShouldStartWithThem', async () => {
    const lines = [4, 5].map((seq) => captionLine('finalTranslated', { seq }));
    const s: CaptionSource = { ...source(null), latestLines: lines };
    function Probe() {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe)));
    expect(feed.lines).toEqual(lines);
  });

  it('useCaptionFeed_WhenLinesArriveBetweenRenderAndSubscribe_ShouldShowThemOnMount', async () => {
    // The line lands on the source after the hook's first read, before its effect subscribes.
    let reads = 0;
    const s: CaptionSource = {
      ...source(null),
      get latestLines() {
        return reads++ === 0 ? [] : [captionLine('finalTranslated', { seq: 6 })];
      },
    };
    function Probe() {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe)));
    expect(feed.lines.map((line) => line.seq)).toEqual([6]);
  });

  it('useCaptionFeed_WhenLanguageKeyChanges_ShouldStartAgainFromLatestLines', async () => {
    let key = 'en';
    let lines = [captionLine('finalTranslated', { seq: 5, lang: 'en', text: 'english' })];
    const s: CaptionSource = {
      ...source(null),
      get languageKey() {
        return key;
      },
      get latestLines() {
        return lines;
      },
    };
    function Probe({ tick }: { tick: number }) {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return createElement('i', { 'data-tick': tick });
    }
    await act(async () => root.render(createElement(Probe, { tick: 0 })));
    expect(feed.lines.map((line) => line.text)).toEqual(['english']);
    key = 'th';
    lines = [captionLine('finalTranslated', { seq: 5, lang: 'th', text: 'thai' })];
    await act(async () => root.render(createElement(Probe, { tick: 1 })));
    expect(feed.lines.map((line) => line.text)).toEqual(['thai']);
  });

  it('applies the events its source delivers, and unsubscribes on unmount', async () => {
    await mount(null);
    expect(feed.state).toBeNull();
    const final = captionLine('finalTranslated');
    await act(async () => handlers.forEach((handler) => handler(final)));
    expect(feed.lines).toEqual([final]);

    await act(async () => root.unmount());
    expect(handlers.size).toBe(0);
    root = createRoot(document.createElement('div'));
  });

  it('applies a captionsState that arrived between the first render and the subscribe', async () => {
    const early = captionsState('pausedLeftApp');
    const late = captionsState('reconnecting');
    // The state moves on after the hook's first read, before its effect subscribes.
    let reads = 0;
    const s: CaptionSource = {
      get latestState() {
        return reads++ === 0 ? early : late;
      },
      subscribe: (handler) => {
        handlers.add(handler);
        return () => void handlers.delete(handler);
      },
    };
    function Probe() {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe)));
    expect(feed.state).toEqual(late);
  });

  it('clears its state and lines on a reset', async () => {
    await mount(captionsState('pausedLeftApp'));
    await act(async () => handlers.forEach((handler) => handler(captionLine('finalTranslated'))));
    await act(async () =>
      handlers.forEach((handler) =>
        handler(
          captionsState('pausedLeftApp', {
            state: 'off',
            pausedBy: null,
            listening: [],
            speakerName: null,
          }),
        ),
      ),
    );
    expect(feed.lines).toEqual([]);
    expect(feed.state?.state).toBe('off');
  });

  it('keeps a newer state delivered before the snapshot is applied', async () => {
    const snapshot = captionsState('pausedLeftApp');
    const newer = captionsState('reconnecting');
    const s: CaptionSource = {
      // Reading the snapshot queues the newer delivery ahead of the hook's own microtask.
      get latestState() {
        queueMicrotask(() => handlers.forEach((handler) => handler(newer)));
        return snapshot;
      },
      subscribe: (handler) => {
        handlers.add(handler);
        return () => void handlers.delete(handler);
      },
    };
    function Probe() {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe)));
    expect(feed.state).toEqual(newer);
  });

  it('starts again when its source changes, even to one holding nothing', async () => {
    const a = source(captionsState('pausedLeftApp'));
    const b = source(null);
    function Probe({ s }: { s: CaptionSource }) {
      const value = useCaptionFeed(s);
      useEffect(() => {
        feed = value;
      });
      return null;
    }
    await act(async () => root.render(createElement(Probe, { s: a })));
    await act(async () => handlers.forEach((handler) => handler(captionLine('finalTranslated'))));
    expect(feed.lines).toHaveLength(1);
    await act(async () => root.render(createElement(Probe, { s: b })));
    expect(feed).toEqual(EMPTY_CAPTION_FEED);
  });
});

import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import {
  EMPTY_CAPTION_FEED,
  reduceCaptions,
  useCaptionFeed,
  type CaptionFeed,
  type CaptionSignal,
  type CaptionSource,
} from './captionFeed';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const run = (events: CaptionSignal[], from: CaptionFeed = EMPTY_CAPTION_FEED) =>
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

  it('starts again from nothing on a reset', () => {
    const live = run([captionLine('finalTranslated'), captionsState('pausedLeftApp')]);
    expect(reduceCaptions(live, { type: 'captionsReset' })).toEqual(EMPTY_CAPTION_FEED);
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
  const handlers = new Set<(event: CaptionSignal) => void>();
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

  it('clears its state and lines on a reset', async () => {
    await mount(captionsState('pausedLeftApp'));
    await act(async () => handlers.forEach((handler) => handler(captionLine('finalTranslated'))));
    await act(async () => handlers.forEach((handler) => handler({ type: 'captionsReset' })));
    expect(feed).toEqual(EMPTY_CAPTION_FEED);
  });
});

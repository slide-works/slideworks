import { describe, expect, it } from 'vitest';
import presentationStateJson from '../../../../contracts/presentation-state.json';
import presenterJson from '../../../../contracts/screens/presenter.json';
import type {
  PresenterViewSummary,
  ReadingInCount,
  SpeakerState,
  TimerSummary,
} from '../../speaker/types';
import {
  aCaptionLine,
  aCaptionSegment,
  aCaptionsState,
  aControlTaken,
  aLivePresentation,
  aPresenterView,
  aPresentationControl,
  aSpeakerState,
  aSpeechModels,
} from './builders';

// Key-subset tests: each summary's keys are a subset of its sample's (the parts read only these).
const keysOf = <T>(keys: Record<keyof T, true>) => Object.keys(keys);
const subset = (keys: string[], sample: object) =>
  expect(Object.keys(sample)).toEqual(expect.arrayContaining(keys));

describe('live-speech builders', () => {
  it('each builder returns a copy of its sample with the literal values', () => {
    expect(aCaptionSegment().kind).toBe('final');
    expect(aCaptionLine().type).toBe('caption');
    expect(aCaptionsState().type).toBe('captionsState');
    expect(aCaptionsState().pausedBy).toBe('leftApp');
    expect(aPresentationControl().name).toBe('Sam Lee');
    expect(aControlTaken().captions.pausedBy).toBe('handedOver');
    expect(aLivePresentation().inControl).toBe('Sam Lee');
    expect(aSpeechModels().models.map((m) => m.purpose)).toContain('vad');
  });

  it('a builder’s copy is not the sample', () => {
    aCaptionLine().text = 'changed';
    expect(aCaptionLine().text).not.toBe('changed');
  });

  it('PresenterViewSummary keys are a subset of presenter.json', () => {
    subset(
      keysOf<Pick<PresenterViewSummary, 'id' | 'title' | 'talkMinutes' | 'parts' | 'slides'>>({
        id: true,
        title: true,
        talkMinutes: true,
        parts: true,
        slides: true,
      }),
      presenterJson,
    );
    const slide = keysOf<PresenterViewSummary['slides'][number]>({
      number: true,
      part: true,
      deepDive: true,
      steps: true,
      headline: true,
      notes: true,
    });
    for (const s of presenterJson.slides) subset(slide, s);
    expect(aPresenterView().slides).toHaveLength(presenterJson.slides.length);
  });

  it('SpeakerState and TimerSummary keys are a subset of presentation-state.json', () => {
    subset(
      keysOf<SpeakerState>({
        deckId: true,
        epoch: true,
        seq: true,
        slide: true,
        step: true,
        black: true,
        skipDeepDives: true,
        timer: true,
        talkMinutes: true,
      }),
      presentationStateJson,
    );
    subset(keysOf<TimerSummary>({ state: true, elapsedMs: true }), presentationStateJson.timer);
    expect(aSpeakerState().slide).toBe(presentationStateJson.slide);
  });

  it('ReadingInCount is SW-886’s {"code": "th", "count": 9, "listeners": 0}', () => {
    const sample: ReadingInCount = JSON.parse('{"code": "th", "count": 9, "listeners": 0}');
    expect(Object.keys(sample).sort()).toEqual(
      keysOf<ReadingInCount>({ code: true, count: true, listeners: true }).sort(),
    );
  });
});

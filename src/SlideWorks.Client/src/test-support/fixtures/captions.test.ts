import captionsJson from '@contracts/screens/captions.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import type { CaptionLine, CaptionsState } from '../../captions/types';
import { CAPTION_LINE_NAMES, CAPTIONS_STATE_NAMES, captionLine, captionsState } from './captions';

const keys = <T>(table: Record<keyof T, true>) => Object.keys(table).sort();

// Every key but source, which only a line sent while caption debug is on carries.
const LINE_KEYS = keys<Omit<CaptionLine, 'source'>>({
  type: true,
  seq: true,
  kind: true,
  lang: true,
  from: true,
  text: true,
  translated: true,
  slide: true,
  revision: true,
});
const STATE_KEYS = keys<CaptionsState>({
  type: true,
  state: true,
  pausedBy: true,
  listening: true,
  speakerName: true,
});

describe('captions.json', () => {
  it('has the samples the fixtures name, and no others', () => {
    expect(Object.keys(captionsJson).sort()).toEqual(
      [...CAPTION_LINE_NAMES, ...CAPTIONS_STATE_NAMES].sort(),
    );
  });

  it.each(CAPTION_LINE_NAMES)('matches CaptionLine: %s', (name) => {
    const line = captionLine(name);
    const expected = name === 'finalDebug' ? [...LINE_KEYS, 'source'].sort() : LINE_KEYS;
    expect(Object.keys(line).sort()).toEqual(expected);
    expect(line.type).toBe('caption');
  });

  it.each(CAPTIONS_STATE_NAMES)('matches CaptionsState: %s', (name) => {
    const state = captionsState(name);
    expect(Object.keys(state).sort()).toEqual(STATE_KEYS);
    expect(state.type).toBe('captionsState');
  });

  it('has the literal values the specs rely on', () => {
    expect(captionLine('partial')).toMatchObject({
      kind: 'partial',
      lang: 'en',
      from: 'en',
      translated: true,
    });
    expect(captionLine('finalTranslated')).toMatchObject({
      kind: 'final',
      lang: 'th',
      from: 'en',
      translated: true,
    });
    expect(captionLine('finalNotTranslated')).toMatchObject({
      kind: 'final',
      lang: 'ja',
      from: 'en',
      translated: false,
    });
    expect(captionsState('pausedLeftApp')).toMatchObject({ state: 'paused', pausedBy: 'leftApp' });
    expect(captionsState('pausedHandedOver')).toMatchObject({
      state: 'paused',
      pausedBy: 'handedOver',
      speakerName: 'Sam Lee',
    });
    expect(captionsState('reconnecting')).toMatchObject({ state: 'reconnecting', pausedBy: null });
  });

  it('hands out copies a test may change', () => {
    captionLine('partial').text = 'changed';
    expect(captionLine('partial').text).toBe(captionsJson.partial.text);
    captionsState('reconnecting').listening.push('ja');
    expect(captionsState('reconnecting').listening).toEqual(['en', 'th']);
  });
});

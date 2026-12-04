// SW-884's captions samples (L0, L2) as typed fixtures, built from src/contracts/screens/captions.json. Each call returns a
// fresh copy, so a test may change its own. captions.test.ts checks the exact key sets and the literal values.
import captionsJson from '@contracts/screens/captions.json' with { type: 'json' };
import type { CaptionLine, CaptionsState } from '../../captions/types';
import type { Widen } from './widen';

const SAMPLES = captionsJson satisfies Record<
  CaptionVariantName,
  Widen<CaptionLine | CaptionsState>
>;

export type CaptionVariantName = keyof typeof captionsJson;

const LINES = ['partial', 'finalTranslated', 'finalNotTranslated', 'finalDebug'] as const;
const STATES = ['pausedLeftApp', 'pausedHandedOver', 'reconnecting'] as const;

export type CaptionLineName = (typeof LINES)[number];
export type CaptionsStateName = (typeof STATES)[number];

export const CAPTION_LINE_NAMES: readonly CaptionLineName[] = LINES;
export const CAPTIONS_STATE_NAMES: readonly CaptionsStateName[] = STATES;

// A caption line: the partial (en), a final translated into Thai from English, a final in Japanese that wasn't
// translated, or a Thai final sent while caption debug is on (it carries its English source).
export function captionLine(
  name: CaptionLineName = 'finalTranslated',
  overrides: Partial<CaptionLine> = {},
): CaptionLine {
  return { ...(structuredClone(SAMPLES[name]) as CaptionLine), ...overrides };
}

// A captionsState: paused because the speaker's phone left the app, paused because control moved to another phone, or
// reconnecting. A live or off state is the same shape with those fields changed: captionsState('pausedLeftApp', { state:
// 'live', pausedBy: null }).
export function captionsState(
  name: CaptionsStateName = 'pausedLeftApp',
  overrides: Partial<CaptionsState> = {},
): CaptionsState {
  return { ...(structuredClone(SAMPLES[name]) as CaptionsState), ...overrides };
}

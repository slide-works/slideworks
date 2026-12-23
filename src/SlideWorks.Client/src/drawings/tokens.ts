import { useLayoutEffect, useState, type RefObject } from 'react';
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { mixColours, nearestPassing, relativeLuminance } from '../templates/editor/contrast';
import type { Tone } from './types';

// The look a drawing is drawn in, read from the --sw-* custom properties in force on its element (SW-1630 C4), so a
// deck's template and palette re-skin every chart.
export type DrawTokens = {
  ink: string;
  muted: string;
  grid: string;
  card: string;
  paper: string;
  accent: string;
  accentPast: string;
  good: string;
  bad: string;
  warn: string;
  fontBody: string;
  fontHead: string;
};

// A built stylesheet may shorten a hex colour to three digits, so both are read.
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function fullHex(value: string): string {
  const digits = value.slice(1).toLowerCase();
  return digits.length === 3
    ? `#${[...digits].map((digit) => digit + digit).join('')}`
    : `#${digits}`;
}

// Lighter than the light-surface colours, so a line and its label read on the dark surface at 4.5:1.
const DARK_SHARE = 0.5;
const DARK_CARD_SHARE = 0.07;
const DARK_PAST_SHARE = 0.4;

// Reads the tokens of `tone` from `element`'s computed style. A token that is missing or not a hex colour
// is an error: a drawing never invents a colour.
export function readDrawTokens(element: Element, tone: Tone): DrawTokens {
  const style = getComputedStyle(element);
  const read = (name: string): string => {
    const value = style.getPropertyValue(`--sw-${name}`).trim();
    if (value === '') throw new Error(`--sw-${name} is not set where the drawing is`);
    return value;
  };
  const colour = (name: string): string => {
    const value = read(name);
    if (!HEX.test(value)) throw new Error(`--sw-${name} is not a hex colour: ${value}`);
    return fullHex(value);
  };
  const fontBody = read('font-body');
  const fontHead = read('font-head');
  if (tone === 'light') {
    return {
      ink: colour('ink'),
      muted: colour('muted'),
      grid: colour('grid'),
      card: colour('card'),
      paper: colour('paper'),
      accent: colour('accent'),
      accentPast: colour('accent-past'),
      good: colour('good'),
      bad: colour('bad'),
      warn: colour('warn'),
      fontBody,
      fontHead,
    };
  }
  const night = colour('night');
  const nightInk = colour('night-ink');
  const glow = colour('accent-glow');
  return {
    ink: nightInk,
    muted: colour('night-muted'),
    grid: colour('night-line'),
    card: mixColours(nightInk, night, DARK_CARD_SHARE),
    paper: night,
    accent: glow,
    accentPast: mixColours(glow, night, DARK_PAST_SHARE),
    good: mixColours(nightInk, colour('good'), DARK_SHARE),
    bad: mixColours(nightInk, colour('bad'), DARK_SHARE),
    warn: mixColours(nightInk, colour('warn'), DARK_SHARE),
    fontBody,
    fontHead,
  };
}

// The tokens of the element `ref` points at, once it is mounted (undefined until then).
export function useDrawTokens(ref: RefObject<Element | null>, tone: Tone): DrawTokens | undefined {
  const [tokens, setTokens] = useState<DrawTokens>();
  useLayoutEffect(() => {
    if (ref.current) setTokens(readDrawTokens(ref.current, tone));
  }, [ref, tone]);
  return tokens;
}

// The font family of a drawing's text, as the style object ECharts and React take. `role` picks the template's body or
// heading face.
export function fontOf(t: DrawTokens, role: 'body' | 'head' = 'body') {
  const { [role === 'head' ? 'fontHead' : 'fontBody']: fontFamily } = t;
  return { fontFamily };
}

// The marks a code window draws its added, removed and lit lines with, in the tone's own colours: the dark window takes
// the dark-surface tokens (readDrawTokens(…, 'dark')), the light one the light-surface tokens. A mark the window's
// ground can't carry (a palette whose good colour is pale, on the light window) is moved to the nearest colour that
// can: signs at 4.5:1 on their tint, the lit bar at 3:1 on the window. Nothing else changes a mark.
export type WindowMarks = { accent: string; good: string; bad: string };

function carried(colour: string, ground: string, tint: number, needed: number): string {
  let current = colour;
  // The tint is made of the mark itself, so moving the mark moves its ground: settle in a few rounds.
  for (let round = 0; round < 6; round += 1) {
    const next = nearestPassing(current, mixColours(current, ground, tint / 100), needed);
    if (next === null || next === current) return next ?? current;
    current = next;
  }
  return current;
}

export function windowMarks(t: DrawTokens, tone: Tone): WindowMarks {
  const { ground, tints } = codeTheme[tone];
  const bar = (colour: string) => nearestPassing(colour, ground, 3) ?? colour;
  return {
    accent: bar(carried(t.accent, ground, tints.lit, 3)),
    good: bar(carried(t.good, ground, tints.added, 4.5)),
    bad: bar(carried(t.bad, ground, tints.removed, 4.5)),
  };
}

// Which code window suits the ground a drawing sits on (SW-1630 D8, D15): the light window on a light ground and the
// dark one on a dark ground. Give it the ground's real colour, such as readDrawTokens(…).paper of the surface the
// drawing is on, not the slide's surface setting: Midnight's normal slides are dark too.
export function windowToneFor(background: string): Tone {
  if (!HEX.test(background)) throw new Error(`${background} is not a hex colour`);
  const luminance = relativeLuminance(fullHex(background));
  if (luminance === null) throw new Error(`${background} is not a hex colour`);
  // Where black and white text read equally well; lighter than this wants dark text, so a light window.
  return luminance > 0.179 ? 'light' : 'dark';
}

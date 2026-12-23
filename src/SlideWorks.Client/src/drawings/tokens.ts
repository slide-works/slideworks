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

// Reads --sw-* values from an element's computed style, once: a missing value or one that is not a hex colour throws.
function reader(element: Element) {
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
  return { read, colour };
}

type Reader = ReturnType<typeof reader>;

// The ground a drawing sits on: the light surface's paper, or the dark surface's night.
const paperOf = (r: Reader, tone: Tone) => r.colour(tone === 'light' ? 'paper' : 'night');

// Only the ground's colour, for a drawing that needs nothing else (the code layout's choice of window): an unrelated
// token that is not a hex colour cannot stop it.
export function readPaper(element: Element, tone: Tone): string {
  return paperOf(reader(element), tone);
}

// The three colours of the dark surface that are made, not read: the same recipe for a chart and for a code window.
const darkMark = (r: Reader, name: 'good' | 'bad' | 'warn') =>
  mixColours(r.colour('night-ink'), r.colour(name), DARK_SHARE);

// Reads the tokens of `tone` from `element`'s computed style. A token that is missing or not a hex colour
// is an error: a drawing never invents a colour.
export function readDrawTokens(element: Element, tone: Tone): DrawTokens {
  const r = reader(element);
  const { colour } = r;
  const fontBody = r.read('font-body');
  const fontHead = r.read('font-head');
  if (tone === 'light') {
    return {
      ink: colour('ink'),
      muted: colour('muted'),
      grid: colour('grid'),
      card: colour('card'),
      paper: paperOf(r, tone),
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
    muted: colour('night-2'),
    grid: colour('night-line'),
    card: mixColours(nightInk, night, DARK_CARD_SHARE),
    paper: night,
    accent: glow,
    accentPast: mixColours(glow, night, DARK_PAST_SHARE),
    good: darkMark(r, 'good'),
    bad: darkMark(r, 'bad'),
    warn: darkMark(r, 'warn'),
    fontBody,
    fontHead,
  };
}

// The tokens of the element `ref` points at, once it is mounted (undefined until then). They are read again after every
// render of the caller and the state changes only when a value differs, so a look that changes around a mounted
// drawing reaches it, and a render that changes nothing does not render again.
export function useDrawTokens(ref: RefObject<Element | null>, tone: Tone): DrawTokens | undefined {
  const [tokens, setTokens] = useState<DrawTokens>();
  useLayoutEffect(() => {
    if (!ref.current) return;
    const next = readDrawTokens(ref.current, tone);
    setTokens((previous) => (previous && sameValues(previous, next) ? previous : next));
  });
  return tokens;
}

function sameValues<T extends object>(a: T, b: T): boolean {
  return (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key]);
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

export function windowMarks(
  t: Pick<DrawTokens, 'accent' | 'good' | 'bad'>,
  tone: Tone,
): WindowMarks {
  const { ground, tints } = codeTheme[tone];
  const bar = (colour: string) => nearestPassing(colour, ground, 3) ?? colour;
  return {
    accent: bar(carried(t.accent, ground, tints.lit, 3)),
    good: bar(carried(t.good, ground, tints.added, 4.5)),
    bad: bar(carried(t.bad, ground, tints.removed, 4.5)),
  };
}

export type WindowMarkName = keyof WindowMarks;

// What a window needs of its element: only accent, good and bad (and what the dark surface makes them from), so an
// unrelated token that is not a hex colour, such as a dark slide's --sw-card, cannot stop it. A mark whose token cannot
// be read is drawn in the window's own ink, which is on its ground at 4.5:1 or better, and is named in `unreadable`:
// the window shows it as data-marks. Nothing is guessed and nothing is thrown, so the page stays.
export function readWindowMarks(
  element: Element,
  tone: Tone,
): { marks: WindowMarks; unreadable: WindowMarkName[] } {
  const r = reader(element);
  const unreadable: WindowMarkName[] = [];
  const source: Record<WindowMarkName, () => string> =
    tone === 'light'
      ? {
          accent: () => r.colour('accent'),
          good: () => r.colour('good'),
          bad: () => r.colour('bad'),
        }
      : {
          accent: () => r.colour('accent-glow'),
          good: () => darkMark(r, 'good'),
          bad: () => darkMark(r, 'bad'),
        };
  const { ink } = codeTheme[tone];
  const raw = {} as Record<WindowMarkName, string>;
  for (const name of ['accent', 'good', 'bad'] as const) {
    try {
      raw[name] = source[name]();
    } catch {
      unreadable.push(name);
      raw[name] = ink;
    }
  }
  const marks = windowMarks(raw, tone);
  // A mark that could not be read is the ink as it is: moving it toward a tint would only hide that it is a stand-in.
  for (const name of unreadable) marks[name] = ink;
  return { marks, unreadable };
}

// The marks of the element `ref` points at, read after every render of the caller like useDrawTokens, and changed only
// when a value differs. Reads three tokens, not the twelve a chart needs: a deck page mounts twenty windows.
export function useWindowMarks(ref: RefObject<Element | null>, tone: Tone) {
  const [read, setRead] = useState<{ marks: WindowMarks; unreadable: WindowMarkName[] }>();
  useLayoutEffect(() => {
    if (!ref.current) return;
    const next = readWindowMarks(ref.current, tone);
    setRead((previous) =>
      previous &&
      sameValues(previous.marks, next.marks) &&
      previous.unreadable.join() === next.unreadable.join()
        ? previous
        : next,
    );
  });
  return read;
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

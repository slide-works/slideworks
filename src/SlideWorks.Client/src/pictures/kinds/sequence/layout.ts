import type { Measure } from '../timeShared';
import type { SequenceData } from './types';

// Every size is in slide pixels and nothing is scaled afterwards: a picture that does not fit its slot at these sizes is
// refused, so no text ends under 20 px.
type Level = {
  size: number; // message text
  actorSize: number;
  actorH: number;
  tile: number;
  inset: number;
  headGap: number;
  minPitch: number;
  maxPitch: number;
};
// Largest first: the two larger steps (SW-1659) are taken only where the slot has room; today's 22 and 20 stay the last two.
const LEVELS: Level[] = [
  {
    size: 26,
    actorSize: 28,
    actorH: 72,
    tile: 50,
    inset: 16,
    headGap: 18,
    minPitch: 62,
    maxPitch: 84,
  },
  {
    size: 24,
    actorSize: 26,
    actorH: 68,
    tile: 46,
    inset: 16,
    headGap: 18,
    minPitch: 56,
    maxPitch: 76,
  },
  {
    size: 22,
    actorSize: 24,
    actorH: 64,
    tile: 44,
    inset: 16,
    headGap: 18,
    minPitch: 52,
    maxPitch: 68,
  },
  {
    size: 20,
    actorSize: 22,
    actorH: 52,
    tile: 36,
    inset: 8,
    headGap: 10,
    minPitch: 40,
    maxPitch: 52,
  },
];

export const BAR_HALF = 7;
export const HEAD_LENGTH = 12;
export const LOOP_WIDTH = 40;
export const LOOP_HEIGHT = 26;
const SELF_EXTRA = 24;
// Cards, texts and loops keep this far from the picture's sides, so a card's shadow is whole.
export const SIDE_MARGIN = 24;
const PAD_X = 16;
const ICON_GAP = 12;
const ACTOR_GAP = 16;
// Room between a text and a lifeline: the bar, the arrow head and some air, so a text never touches either.
const TEXT_MARGIN = BAR_HALF + HEAD_LENGTH + 9;
const LINE_HEIGHT = 1.2;
const LABEL_GAP = 4;

export const weightOf = (m: { kind?: string; highlight?: boolean }) =>
  m.highlight === true ? 700 : m.kind === 'reply' ? 400 : 500;

export type PlacedActor = { x: number; cardX: number; cardW: number; cardY: number; cardH: number };
export type PlacedMessage = {
  y: number;
  fromX: number;
  toX: number;
  self: boolean;
  textX: number;
  textY: number;
  textW: number;
  weight: number;
};
export type PlacedBar = { actor: number; x: number; top: number; bottom: number };
export type Placed = {
  level: Level;
  lineHeight: number;
  lifeTop: number;
  lifeBottom: number;
  actors: PlacedActor[];
  messages: PlacedMessage[];
  bars: PlacedBar[];
};
export type Result = { placed: Placed } | { error: string };

function tryLevel(
  data: SequenceData,
  measure: Measure,
  slot: { width: number; height: number },
  level: Level,
): Result {
  const { actors, messages } = data;
  const index = new Map(actors.map((a, i) => [a.id, i] as const));
  const cardW = actors.map(
    (a) =>
      PAD_X * 2 +
      (a.icon === undefined ? 0 : level.tile + ICON_GAP) +
      measure(a.label, 600, level.actorSize),
  );
  // Gaps between neighbouring lifelines: wide enough for the two cards, then for the texts that sit between them.
  const gaps = cardW.slice(1).map((w, i) => (cardW[i]! + w) / 2 + ACTOR_GAP);
  const headerWidth =
    cardW[0]! / 2 + gaps.reduce((a, b) => a + b, 0) + cardW.at(-1)! / 2 + SIDE_MARGIN * 2;
  if (headerWidth > slot.width)
    return {
      error: `data.actors: too wide for this picture: the actor names need ${Math.ceil(headerWidth)} px across and the slot has ${slot.width}. Use fewer actors, shorter names or no icons, or a wider slot`,
    };
  const widths = messages.map((m) => measure(m.text, weightOf(m), level.size));
  let rightExtra = 0;
  messages.forEach((m, k) => {
    const a = index.get(m.from)!;
    const b = index.get(m.to)!;
    if (a === b) {
      const need = BAR_HALF + LOOP_WIDTH + 12 + widths[k]! + TEXT_MARGIN;
      if (a < gaps.length) gaps[a] = Math.max(gaps[a]!, need);
      else rightExtra = Math.max(rightExtra, need - TEXT_MARGIN);
      return;
    }
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const need = widths[k]! + TEXT_MARGIN * 2;
    let widest = lo;
    for (let g = lo; g < hi; g++) if (gaps[g]! > gaps[widest]!) widest = g;
    if (gaps[widest]! < need) gaps[widest] = need;
  });
  const left = SIDE_MARGIN + cardW[0]! / 2;
  const natural =
    left + gaps.reduce((a, b) => a + b, 0) + Math.max(cardW.at(-1)! / 2, rightExtra) + SIDE_MARGIN;
  if (natural > slot.width)
    return {
      error: `data.messages: too wide for this picture: the messages and actor names need ${Math.ceil(natural)} px across and the slot has ${slot.width}. Use fewer actors, shorter message texts or a wider slot`,
    };
  // Spare width goes to the gaps, a little to each, and the rest to the margins.
  const spare = slot.width - natural;
  const share = gaps.length === 0 ? 0 : Math.min(spare / gaps.length, 90);
  const shift = (spare - share * gaps.length) / 2;
  const xs = [left + shift];
  gaps.forEach((g) => xs.push(xs.at(-1)! + g + share));

  const lineHeight = Math.round(level.size * LINE_HEIGHT);
  const rowExtra: number[] = messages.map((m) => (m.from === m.to ? SELF_EXTRA : 0));
  const first = lineHeight + LABEL_GAP + 6;
  const lifeTop = level.inset + level.actorH + level.headGap;
  const last = messages.length - 1;
  const endPad = (messages[last]!.from === messages[last]!.to ? LOOP_HEIGHT : 0) + 16;
  const heightAt = (pitch: number) =>
    lifeTop +
    first +
    (messages.length - 1) * pitch +
    rowExtra.slice(0, last).reduce((a, b) => a + b, 0) +
    endPad +
    level.inset;
  let pitch = level.maxPitch;
  while (pitch > level.minPitch && heightAt(pitch) > slot.height) pitch--;
  if (heightAt(pitch) > slot.height)
    return {
      error: `data.messages: too many for this picture: ${messages.length} messages need ${heightAt(pitch)} px of height and the slot has ${slot.height}. Use fewer messages, fewer messages to an actor itself, or a taller slot`,
    };
  // Centred in the height that is left.
  const top = Math.floor((slot.height - heightAt(pitch)) / 2);
  let y = lifeTop + first + top;
  const placedMessages: PlacedMessage[] = [];
  messages.forEach((m, k) => {
    const a = index.get(m.from)!;
    const b = index.get(m.to)!;
    const self = a === b;
    const dir = b > a ? 1 : -1;
    let textX: number;
    let textY: number;
    if (self) {
      textX = xs[a]! + BAR_HALF + LOOP_WIDTH + 12;
      textY = y + (LOOP_HEIGHT - lineHeight) / 2;
    } else {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      let widest = lo;
      for (let g = lo; g < hi; g++)
        if (xs[g + 1]! - xs[g]! > xs[widest + 1]! - xs[widest]!) widest = g;
      textX = (xs[widest]! + xs[widest + 1]!) / 2 - widths[k]! / 2;
      textY = y - LABEL_GAP - lineHeight;
    }
    placedMessages.push({
      y,
      fromX: xs[a]! + (self ? BAR_HALF : dir * BAR_HALF),
      toX: self ? xs[a]! + BAR_HALF : xs[b]! - dir * BAR_HALF,
      self,
      textX,
      textY,
      textW: widths[k]!,
      weight: weightOf(m),
    });
    y += pitch + rowExtra[k]!;
  });
  const bars: PlacedBar[] = actors.map((_, i) => {
    const ys = messages.flatMap((m, k) =>
      index.get(m.from) === i || index.get(m.to) === i
        ? [placedMessages[k]!.y, placedMessages[k]!.y + (placedMessages[k]!.self ? LOOP_HEIGHT : 0)]
        : [],
    );
    return {
      actor: i,
      x: xs[i]!,
      top: ys.length === 0 ? lifeTop + top : Math.min(...ys) - 14,
      bottom: ys.length === 0 ? lifeTop + top : Math.max(...ys) + 14,
    };
  });
  return {
    placed: {
      level,
      lineHeight,
      lifeTop: lifeTop + top - level.headGap,
      lifeBottom: heightAt(pitch) + top - level.inset,
      actors: xs.map((x, i) => ({
        x,
        cardX: x - cardW[i]! / 2,
        cardW: cardW[i]!,
        cardY: level.inset + top,
        cardH: level.actorH,
      })),
      messages: placedMessages,
      bars,
    },
  };
}

// Places the diagram at the roomiest size that fits the slot, and says what to change when none does.
export function layoutSequence(
  data: SequenceData,
  measure: Measure,
  slot: { width: number; height: number },
): Result {
  let refusal: Result | undefined;
  for (const level of LEVELS) {
    const result = tryLevel(data, measure, slot, level);
    if ('placed' in result) return result;
    refusal = result;
  }
  return refusal!;
}

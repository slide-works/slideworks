// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BAR_HALF, layoutSequence, type Placed } from './sequence/layout';
import type { SequenceData } from './sequence/types';

// Text widths as the page measures them, estimated: a capital W is wide.
const measure = (text: string, _weight: number, size: number) =>
  Math.ceil(text.length * size * (text.includes('W') ? 0.85 : 0.5)) + 1;

const SLOTS = {
  image: { width: 1680, height: 580 },
  'image-points': { width: 936, height: 580 },
  'image-right': { width: 856, height: 840 },
  column: { width: 820, height: 620 },
} as const;
const MARGIN = 24;

// A small seeded generator, so a failing diagram can be drawn again.
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Box = { l: number; r: number; t: number; b: number };
const overlap = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

// What is wrong with a drawing that was placed, one line each; nothing is wrong when the list is empty.
function faults(data: SequenceData, placed: Placed, slot: { width: number; height: number }) {
  const out: string[] = [];
  const index = new Map(data.actors.map((a, i) => [a.id, i] as const));
  placed.actors.forEach((a, i) => {
    if (a.cardX < MARGIN - 0.01) out.push(`card ${i} is ${a.cardX} px from the left edge`);
    if (a.cardX + a.cardW > slot.width - MARGIN + 0.01)
      out.push(`card ${i} ends ${slot.width - a.cardX - a.cardW} px from the right edge`);
  });
  const texts: Box[] = placed.messages.map((p) => ({
    l: p.textX,
    r: p.textX + p.textW,
    t: p.textY,
    b: p.textY + placed.lineHeight,
  }));
  placed.messages.forEach((p, k) => {
    const m = data.messages[k]!;
    const from = placed.actors[index.get(m.from)!]!.x;
    const to = placed.actors[index.get(m.to)!]!.x;
    const t = texts[k]!;
    if (t.l < MARGIN - 0.01) out.push(`text ${k} starts ${t.l} px from the left edge`);
    if (t.r > slot.width - MARGIN + 0.01)
      out.push(`text ${k} ends ${slot.width - t.r} px from the right edge`);
    if (t.t < 0 || t.b > slot.height) out.push(`text ${k} is outside the height`);
    if (p.self) {
      if (Math.abs(p.fromX - (from + BAR_HALF)) > 0.01)
        out.push(`loop ${k} does not leave its bar`);
      if (t.l < from + BAR_HALF) out.push(`loop text ${k} is on its own bar`);
    } else {
      const dir = Math.sign(to - from);
      if (Math.abs(p.fromX - (from + dir * BAR_HALF)) > 0.01)
        out.push(`arrow ${k} starts at ${p.fromX}, not at the bar of its sender at ${from}`);
      if (Math.abs(p.toX - (to - dir * BAR_HALF)) > 0.01)
        out.push(`arrow ${k} ends at ${p.toX}, not at the bar of its receiver at ${to}`);
      if (t.b > p.y - 2 || p.y - t.b > 12)
        out.push(`text ${k} is not just above its arrow (text ends ${t.b}, arrow at ${p.y})`);
      if (t.l < Math.min(from, to) || t.r > Math.max(from, to))
        out.push(`text ${k} is not between the two actors of its arrow`);
    }
    placed.actors.forEach((a, i) => {
      const crosses = t.l < a.x + BAR_HALF + 4 && t.r > a.x - BAR_HALF - 4;
      if (crosses && !(p.self && i === index.get(m.from)))
        out.push(`text ${k} is on lifeline ${i}`);
    });
  });
  texts.forEach((a, i) =>
    texts.slice(i + 1).forEach((b, j) => {
      if (overlap(a, b)) out.push(`text ${i} is over text ${i + 1 + j}`);
    }),
  );
  placed.bars.forEach((bar) => {
    texts.forEach((t, k) => {
      if (overlap({ l: bar.x - BAR_HALF, r: bar.x + BAR_HALF, t: bar.top, b: bar.bottom }, t))
        out.push(`text ${k} is on the bar of actor ${bar.actor}`);
    });
  });
  return out;
}

const WORDS = ['Ask', 'Price', 'Get rates for 3 nights', 'Write to disk', 'Look up the price'];
function diagram(next: () => number, loopEverywhere: boolean): SequenceData {
  const n = 2 + Math.floor(next() * 5);
  const actors = Array.from({ length: n }, (_, i) => {
    const wide = next() < 0.2;
    const length = 3 + Math.floor(next() * 18);
    return {
      id: `a${i}`,
      label: (wide ? 'W' : 'n').repeat(length),
      ...(next() < 0.4 ? { icon: 'bolt' } : {}),
    };
  });
  const count = 1 + Math.floor(next() * 12);
  const text = () => {
    const wide = next() < 0.2;
    const base = WORDS[Math.floor(next() * WORDS.length)]!;
    return (wide ? base.replace(/[a-z ]/g, 'W') : base).repeat(next() < 0.3 ? 2 : 1).slice(0, 40);
  };
  const messages = Array.from({ length: count }, (_, k) => {
    const from = loopEverywhere && k < n ? k : Math.floor(next() * n);
    const to = loopEverywhere && k < n ? k : next() < 0.25 ? from : Math.floor(next() * n);
    return { from: `a${from}`, to: `a${to}`, text: text() };
  });
  return { actors, messages };
}

describe('sequence layout, drawn at random', () => {
  for (const [name, slot] of Object.entries(SLOTS)) {
    it(`layout_WhenCheckedOnManyDiagramsIn_${name.replace('-', '_')}_ShouldKeepEveryTextAndCardInsideTheMargin`, () => {
      const next = random(name.length * 7919);
      let placedCount = 0;
      const found: string[] = [];
      for (let i = 0; i < 300; i++) {
        const data = diagram(next, i % 3 === 0);
        const result = layoutSequence(data, measure, slot);
        if ('error' in result) {
          expect(result.error).toMatch(
            /^data\.(actors|messages): too (wide|many) for this picture/,
          );
          continue;
        }
        placedCount++;
        for (const f of faults(data, result.placed, slot))
          found.push(`${f}: ${JSON.stringify(data)}`);
      }
      expect(found.slice(0, 3)).toEqual([]);
      expect(placedCount).toBeGreaterThan(name === 'image' ? 100 : 20);
    });
  }

  it('layout_WhenTheLastActorLoopsToItself_ShouldEndItsTextInsideTheMarginAtImageAndColumn', () => {
    const data: SequenceData = {
      actors: [
        { id: 'web', label: 'Web app' },
        { id: 'orders', label: 'Orders' },
        { id: 'db', label: 'Database' },
      ],
      messages: [
        { from: 'web', to: 'orders', text: 'Place an order' },
        { from: 'orders', to: 'db', text: 'Save it' },
        { from: 'db', to: 'db', text: 'Write to disk' },
      ],
    };
    for (const slot of [SLOTS.image, SLOTS.column]) {
      const result = layoutSequence(data, measure, slot);
      if ('error' in result) throw new Error(result.error);
      const loop = result.placed.messages[2]!;
      expect(loop.textX + loop.textW).toBeLessThanOrEqual(slot.width - MARGIN);
      expect(faults(data, result.placed, slot)).toEqual([]);
    }
  });

  it('layout_WhenALoopSitsOnTheLastActorOfTheGuideSample_ShouldBeDrawnAtImage', () => {
    const data: SequenceData = {
      actors: ['Web app', 'BFF', 'Rates', 'Redis', 'Supplier API'].map((label, i) => ({
        id: `a${i}`,
        label,
        icon: 'bolt',
      })),
      messages: [
        { from: 'a0', to: 'a1', text: 'Get rates for 3 nights' },
        { from: 'a4', to: 'a4', text: 'Look up the price' },
      ],
    };
    const result = layoutSequence(data, measure, SLOTS.image);
    if ('error' in result) throw new Error(result.error);
    expect(faults(data, result.placed, SLOTS.image)).toEqual([]);
  });
});

describe('sequence layout, the small size', () => {
  it('layout_WhenSixActorsAndNineMessagesAreTight_ShouldGiveTheRowsUpToFiftyTwoPixels', () => {
    const data: SequenceData = {
      actors: Array.from({ length: 6 }, (_, i) => ({
        id: `a${i}`,
        label: `Actor ${i}`,
        icon: 'bolt',
      })),
      messages: Array.from({ length: 9 }, (_, i) => ({
        from: `a${i % 5}`,
        to: `a${(i % 5) + 1}`,
        text: 'Ask for a price',
      })),
    };
    const result = layoutSequence(data, measure, SLOTS.image);
    if ('error' in result) throw new Error(result.error);
    const ys = result.placed.messages.map((m) => m.y);
    expect(ys[1]! - ys[0]!).toBeGreaterThan(40);
    expect(ys[1]! - ys[0]!).toBeLessThanOrEqual(68);
  });
});

describe('sequence layout, the larger sizes (SW-1659)', () => {
  const few: SequenceData = {
    actors: ['Web app', 'Orders', 'Database'].map((label, i) => ({ id: `a${i}`, label })),
    messages: [
      { from: 'a0', to: 'a1', text: 'Place an order' },
      { from: 'a1', to: 'a2', text: 'Save it' },
      { from: 'a2', to: 'a1', text: 'Saved', kind: 'reply' },
    ],
  };
  const tight: SequenceData = {
    actors: Array.from({ length: 6 }, (_, i) => ({
      id: `a${i}`,
      label: `Actor ${i}`,
      icon: 'bolt',
    })),
    messages: Array.from({ length: 9 }, (_, i) => ({
      from: `a${i % 5}`,
      to: `a${(i % 5) + 1}`,
      text: 'Ask for a price',
    })),
  };

  it('layout_WhenTheImageSlotHasRoom_ShouldSetTheMessagesAtTwentySix', () => {
    const result = layoutSequence(few, measure, SLOTS.image);
    if ('error' in result) throw new Error(result.error);
    expect(result.placed.level.size).toBe(26);
    expect(faults(few, result.placed, SLOTS.image)).toEqual([]);
  });

  it('layout_WhenTheSlotIsTooNarrowForTheLargerSize_ShouldFallBackToTwenty', () => {
    const result = layoutSequence(few, measure, { width: 520, height: 580 });
    if ('error' in result) throw new Error(result.error);
    expect(result.placed.level.size).toBe(20);
  });

  it('layout_WhenSixActorsAndNineMessagesFillTheImageSlot_ShouldStillDrawAtTwenty', () => {
    const result = layoutSequence(tight, measure, SLOTS.image);
    if ('error' in result) throw new Error(result.error);
    expect(result.placed.level.size).toBe(20);
  });
});

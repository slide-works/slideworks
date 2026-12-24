// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { layoutTrace, type Look, type Placed } from './trace/layout';
import type { TraceData } from './trace/types';

const measure = (text: string, _weight: number, size: number) =>
  Math.ceil(text.length * size * (text.includes('W') ? 0.85 : 0.52)) + 1;

const SLOTS = {
  image: { width: 1680, height: 580 },
  'image-points': { width: 936, height: 580 },
  'image-right': { width: 856, height: 840 },
  column: { width: 820, height: 620 },
} as const;
const INSET = 16;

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

// What is wrong with a drawing that was placed, one line each.
function faults(placed: Placed, slot: { width: number; height: number }, data: TraceData) {
  const out: string[] = [];
  const { lineHeight, size } = placed;
  const nameW = (row: Placed['rows'][number]) =>
    measure(
      row.index === data.spans.length ? data.compare!.label : data.spans[row.index]!.name,
      600,
      size,
    );
  const boxes: { what: string; box: Box; text: boolean }[] = [];
  placed.ticks.forEach((t, i) =>
    boxes.push({
      what: `tick label ${i}`,
      box: {
        l: t.x - t.w / 2,
        r: t.x + t.w / 2,
        t: placed.axis.labelY,
        b: placed.axis.labelY + 24,
      },
      text: true,
    }),
  );
  for (const row of placed.rows) {
    const y = row.top + (row.height - lineHeight) / 2;
    const bar = { l: row.barX, r: row.barX + row.barW, t: row.barY, b: row.barY + row.barH };
    const text = { l: row.textX, r: row.textX + row.textW, t: y, b: y + lineHeight };
    const name = { l: row.nameX, r: row.nameX + nameW(row), t: y, b: y + lineHeight };
    boxes.push({ what: `name ${row.index}`, box: name, text: true });
    boxes.push({ what: `length ${row.index}`, box: text, text: true });
    if (row.pillX !== undefined)
      boxes.push({
        what: `pill ${row.index}`,
        box: { l: row.pillX, r: row.pillX + row.pillW!, t: y, b: y + lineHeight },
        text: true,
      });
    if (row.place === 'inside') {
      if (text.l < bar.l || text.r > bar.r) out.push(`length ${row.index} is not inside its bar`);
    } else boxes.push({ what: `bar ${row.index}`, box: bar, text: false });
    if (text.r > slot.width - INSET + 0.01)
      out.push(`length ${row.index} ends outside the picture`);
    if (text.l < 0) out.push(`length ${row.index} starts outside the picture`);
    if (bar.r > slot.width - INSET + 0.01) out.push(`bar ${row.index} ends outside the picture`);
    if (text.b > slot.height) out.push(`length ${row.index} is under the bottom`);
    if (bar.l < placed.axis.x0 - 0.01) out.push(`bar ${row.index} starts left of the axis`);
  }
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      if ((a.text || b.text) && overlap(a.box, b.box)) out.push(`${a.what} is over ${b.what}`);
    }),
  );
  if (size < 20) out.push(`text is ${size} px`);
  if (placed.pitch > 64) out.push(`rows are ${placed.pitch} px`);
  const compare = data.compare;
  if (compare !== undefined && placed.rows.length !== data.spans.length + 1)
    out.push('the comparison has no row');
  return out;
}

const names = ['Root', 'GetStay', 'A longer span name', 'POST /price', 'Render card'];
function trace(next: () => number): { data: TraceData; look: Look } {
  const count = 1 + Math.floor(next() * 14);
  const total = [100, 930, 1000, 12000][Math.floor(next() * 4)]!;
  const spans = Array.from({ length: count }, (_, i) => {
    const wide = next() < 0.15;
    const base = `${names[Math.floor(next() * names.length)]!} ${i}`;
    const start = next() < 0.3 ? 0 : Math.round(next() * total * 0.9);
    const duration = next() < 0.3 ? total - start : Math.round(next() * (total - start));
    const kinds = ['normal', 'normal', 'slow', 'error'] as const;
    return {
      name: wide ? base.replace(/[a-z]/g, 'W') : base,
      start,
      duration,
      ...(i > 0 && next() < 0.6 ? { parent: '' } : {}),
      kind: kinds[Math.floor(next() * 4)]!,
    };
  });
  spans.forEach((s, i) => {
    if (s.parent !== undefined) s.parent = spans[Math.floor(next() * i)]!.name;
  });
  const data: TraceData = {
    unit: 'ms',
    spans,
    ...(next() < 0.5
      ? {
          compare: {
            label: next() < 0.2 ? 'W'.repeat(12) : 'Last week',
            total: next() < 0.5 ? total : Math.round(next() * total * 1.5),
          },
        }
      : {}),
  };
  const mode = Math.floor(next() * 3);
  return { data, look: { inside: (i) => (mode === 0 ? false : mode === 1 ? true : i % 2 === 0) } };
}

describe('trace layout, drawn at random', () => {
  for (const [name, slot] of Object.entries(SLOTS)) {
    it(`layout_WhenCheckedOnManyTracesIn_${name.replace('-', '_')}_ShouldKeepEveryTextWholeAndOffEveryBar`, () => {
      const next = random(name.length * 104729);
      let placedCount = 0;
      const found: string[] = [];
      for (let i = 0; i < 300; i++) {
        const { data, look } = trace(next);
        const result = layoutTrace(data, measure, slot, look);
        if ('error' in result) {
          expect(result.error).toMatch(
            /^data\.(spans: too many|spans\[\d+\]\.name: ".*" with its indent is too wide|compare\.label: ".*" is too wide|spans\[\d+\]: no room|compare: no room)/,
          );
          continue;
        }
        placedCount++;
        for (const f of faults(result.placed, slot, data))
          found.push(`${f}: ${JSON.stringify(data)}`);
      }
      expect(found.slice(0, 3)).toEqual([]);
      expect(placedCount).toBeGreaterThan(name === 'image' ? 100 : 20);
    });
  }
});

describe('trace layout, a length that stands beside its bar', () => {
  const spans = [
    { name: 'Root', start: 0, duration: 930 },
    { name: 'Load', start: 20, duration: 400, parent: 'Root' },
  ];
  for (const [name, slot] of Object.entries(SLOTS)) {
    for (const total of [100, 1000, 12000]) {
      it(`layout_WhenTheComparisonEndsOnTheLastTick_${total}_In_${name.replace('-', '_')}_ShouldBeDrawnWithItsLengthBesideIt`, () => {
        const data: TraceData = {
          unit: 'ms',
          spans: spans.map((s) => ({ ...s, duration: Math.min(s.duration, total) })),
          compare: { label: 'Last week', total },
        };
        const result = layoutTrace(data, measure, slot, { inside: () => true });
        if ('error' in result) throw new Error(result.error);
        const row = result.placed.rows.at(-1)!;
        expect(row.place).not.toBe('inside');
        expect(faults(result.placed, slot, data)).toEqual([]);
      });
    }
  }

  it('layout_WhenAParentFillsTheWholeAxisAndItsColourCarriesNoInk_ShouldWriteItsLengthBesideIt', () => {
    const data: TraceData = { unit: 'ms', spans: [{ name: 'Root', start: 0, duration: 1000 }] };
    for (const slot of Object.values(SLOTS)) {
      const result = layoutTrace(data, measure, slot, { inside: () => false });
      if ('error' in result) throw new Error(result.error);
      expect(result.placed.rows[0]!.place).toBe('right');
      expect(faults(result.placed, slot, data)).toEqual([]);
    }
  });
});

describe('trace layout, words of refusal', () => {
  it('layout_WhenTheComparisonLabelIsTheWidest_ShouldRefuseAtTheLabelAndQuoteIt', () => {
    const label = 'W'.repeat(24);
    const data: TraceData = {
      unit: 'ms',
      spans: [
        { name: 'Root', start: 0, duration: 100 },
        { name: 'Load', start: 10, duration: 50 },
      ],
      compare: { label, total: 90 },
    };
    for (const slot of [SLOTS['image-points'], SLOTS['image-right'], SLOTS.column]) {
      // Wide letters, as the widest 24 characters are set: a whole em each.
      const wide = (text: string, _weight: number, size: number) => text.length * size;
      const result = layoutTrace(data, wide, slot, { inside: () => true });
      expect(result).toEqual({
        error: expect.stringMatching(
          new RegExp(
            `^data\\.compare\\.label: "${label}" is too wide for this picture: it needs \\d+ px of the ${slot.width} px`,
          ),
        ),
      });
    }
  });
});

describe('trace layout, rows', () => {
  it('layout_WhenThereAreFewSpans_ShouldGrowTheRowsToSixtyFourThenCentreTheBlock', () => {
    const data: TraceData = {
      unit: 'ms',
      spans: [
        { name: 'Root', start: 0, duration: 100 },
        { name: 'Load', start: 10, duration: 50, parent: 'Root' },
        { name: 'Save', start: 60, duration: 30, parent: 'Root' },
      ],
    };
    const slot = SLOTS.column;
    const result = layoutTrace(data, measure, slot, { inside: () => true });
    if ('error' in result) throw new Error(result.error);
    const { placed } = result;
    expect(placed.pitch).toBe(64);
    const above = placed.axis.labelY;
    const below = slot.height - (placed.rows.at(-1)!.top + placed.pitch);
    // The block of axis and rows sits in the middle of the slot: the room above and below differ by 12 px at most (the
    // axis's own breathing room).
    expect(Math.abs(above - below)).toBeLessThanOrEqual(13);
    expect(above).toBeGreaterThan(40);
  });
});

describe('trace layout, the larger sizes (SW-1659)', () => {
  const rowsOf = (count: number): TraceData => ({
    unit: 'ms',
    spans: Array.from({ length: count }, (_, i) => ({
      name: `Step ${i}`,
      start: i * 50,
      duration: 100,
    })),
  });
  const sizeAt = (count: number, slot: { width: number; height: number }) => {
    const result = layoutTrace(rowsOf(count), measure, slot, { inside: () => true });
    if ('error' in result) throw new Error(result.error);
    expect(faults(result.placed, slot, rowsOf(count))).toEqual([]);
    return result.placed.size;
  };

  it('layout_WhenFewRowsStandInTheImageSlot_ShouldSetTheNamesAtTwentySix', () => {
    expect(sizeAt(6, SLOTS.image)).toBe(26);
  });

  it('layout_WhenTheRowsAreLessTall_ShouldStepDownToTwentyFourThenTwentyTwo', () => {
    expect(sizeAt(9, SLOTS.image)).toBe(24);
    expect(sizeAt(10, SLOTS.image)).toBe(22);
  });

  it('layout_WhenTheImageSlotIsFullOfRows_ShouldStillDrawAtTwenty', () => {
    expect(sizeAt(15, SLOTS.image)).toBe(20);
  });
});

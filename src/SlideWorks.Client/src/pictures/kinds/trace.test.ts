// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './trace';
import { layoutTrace } from './trace/layout';
import type { TraceData } from './trace/types';
import { inWords } from './trace/words';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync(
  new URL('../../../../contracts/pictures/trace.md', import.meta.url),
  'utf8',
);

const valid: TraceData = {
  unit: 'ms',
  spans: [
    { name: 'Root', start: 0, duration: 10 },
    { name: 'Child', start: 1, duration: 5, parent: 'Root', kind: 'slow' },
  ],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}
const withSpans = (spans: unknown[]) => errorsOf({ ...valid, spans }).errors;

describe('trace kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const sample = /```json\n([\s\S]*?)\n```/.exec(guide)![1]!;
    const file = JSON.parse(sample) as { kind: string; data: unknown };
    expect(file.kind).toBe('trace');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenASpanIsZeroOrHasAComparison_ShouldAcceptIt', () => {
    const data = {
      ...valid,
      spans: [{ name: 'Zero', start: 0, duration: 0 }],
      compare: { label: 'Last week', total: 0 },
    };
    expect(errorsOf(data).errors).toEqual([]);
  });

  it('check_WhenAParentComesLater_ShouldRefuseIt', () => {
    expect(
      withSpans([
        { name: 'A', start: 0, duration: 1, parent: 'B' },
        { name: 'B', start: 0, duration: 1 },
      ]),
    ).toEqual(['data.spans[0].parent: "B" comes later: a parent must be an earlier span']);
  });

  it('check_WhenASpanIsItsOwnParent_ShouldRefuseIt', () => {
    expect(withSpans([{ name: 'A', start: 0, duration: 1, parent: 'A' }])).toEqual([
      'data.spans[0].parent: a span cannot be its own parent',
    ]);
  });

  it('check_WhenAParentIsUnknown_ShouldRefuseItAtItsPath', () => {
    expect(
      withSpans([
        { name: 'A', start: 0, duration: 1 },
        { name: 'B', start: 0, duration: 1, parent: 'x' },
      ]),
    ).toEqual(['data.spans[1].parent: no span called "x"']);
  });

  it('check_WhenTwoSpansShareAName_ShouldRefuseTheSecond', () => {
    expect(
      withSpans([
        { name: 'A', start: 0, duration: 1 },
        { name: 'A', start: 1, duration: 1 },
      ]),
    ).toEqual(['data.spans[1].name: duplicate name "A"']);
  });

  it('check_WhenAChildEndsAfterItsParent_ShouldAcceptIt', () => {
    expect(
      withSpans([
        { name: 'A', start: 0, duration: 1 },
        { name: 'B', start: 0, duration: 500, parent: 'A' },
      ]),
    ).toEqual([]);
  });

  it('check_WhenAKeyIsUnknown_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, scale: 'log' }).errors).toEqual(['data.scale: unknown field']);
    expect(withSpans([{ name: 'A', start: 0, duration: 1, colour: 'red' }])).toEqual([
      'data.spans[0].colour: unknown field',
    ]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneWithItsPath', () => {
    expect(errorsOf({ ...valid, spans: [] }).errors).toEqual(['data.spans: at least 1 item']);
    expect(
      withSpans(Array.from({ length: 15 }, (_, i) => ({ name: `s${i}`, start: 0, duration: 1 }))),
    ).toEqual(['data.spans: at most 14 items']);
    expect(
      errorsOf({
        unit: 'min',
        spans: [{ name: 'n'.repeat(33), start: -1, duration: -2, kind: 'fast' }],
        compare: { label: 'l'.repeat(25), total: -3 },
      }).errors.map((e) => e.replace(/ \(got.*$/, '').replace(/ \(.*$/, '')),
    ).toEqual([
      expect.stringContaining('data.unit: expected one of'),
      'data.spans[0].name: at most 32 characters',
      'data.spans[0].start: at least 0',
      'data.spans[0].duration: at least 0',
      expect.stringContaining('data.spans[0].kind: expected one of'),
      'data.compare.label: at most 24 characters',
      'data.compare.total: at least 0',
    ]);
  });

  it('inWords_WhenGiven_ShouldGiveEverySpanWithStartLengthParentAndKindAndTheComparison', () => {
    const words = inWords({
      ...valid,
      spans: [valid.spans[0]!, { ...valid.spans[1]!, start: 0.4, duration: 1234.5 }],
      compare: { label: 'Last week', total: 9 },
    });
    expect(words).toContain('Span 1: Root, kind normal, starts at 0 ms, lasts 10 ms, no parent.');
    expect(words).toContain(
      'Span 2: Child, kind slow, starts at 0.4 ms, lasts 1,234.5 ms, parent Root.',
    );
    expect(words).toContain(
      'Comparison: Last week took 9 ms in total; this trace ends at 1,234.9 ms.',
    );
  });

  it('guide_WhenItSaysWhatFits_ShouldTellToCountStartFromTheStartOfTheTraceAndGiveTheTable', () => {
    expect(guide).toContain(
      'Count `start` from the start of the trace, so the first span starts at 0',
    );
    expect(guide).toContain('| `column` (820 x 620) |');
  });

  it('inWords_WhenASumHasFloatingPointNoise_ShouldWriteItClean', () => {
    const words = inWords({
      unit: 's',
      spans: [{ name: 'A', start: 0.1, duration: 0.2 }],
      compare: { label: 'Before', total: 1 },
    });
    expect(words).toContain('this trace ends at 0.3 s');
    expect(words).toContain('Trace of 1 span in seconds');
  });
});

// Text widths as the page measures them, estimated here.
const measure = (text: string, _weight: number, size: number) => text.length * size * 0.55;
const slot = { width: 1680, height: 580 };
const never = { inside: () => false };
const roomy = { inside: () => true };

describe('trace layout', () => {
  it('layout_WhenASpanIsGiven_ShouldPutItsBarAtItsStartAndLengthOnTheAxis', () => {
    const data: TraceData = {
      unit: 'ms',
      spans: [
        { name: 'A', start: 250, duration: 500 },
        { name: 'B', start: 0, duration: 1000 },
      ],
    };
    const result = layoutTrace(data, measure, slot, roomy);
    if (!('placed' in result)) throw new Error(result.error);
    const { axis, rows } = result.placed;
    const x = (v: number) => axis.x0 + (v / axis.hi) * (axis.x1 - axis.x0);
    expect(rows[0]!.barX).toBeCloseTo(x(250), 6);
    expect(rows[0]!.barW).toBeCloseTo(x(500) - x(0), 6);
    expect(rows[1]!.barX).toBeCloseTo(x(0), 6);
  });

  it('layout_WhenASpanIsFarShorterThanItsParent_ShouldDrawItAtTheMinimumWidthAndWriteItsTrueLength', () => {
    const data: TraceData = {
      unit: 'ms',
      spans: [
        { name: 'A', start: 0, duration: 1000 },
        { name: 'B', start: 10, duration: 0.4, parent: 'A' },
        { name: 'C', start: 20, duration: 0, parent: 'A' },
      ],
    };
    const result = layoutTrace(data, measure, slot, roomy);
    if (!('placed' in result)) throw new Error(result.error);
    const rows = result.placed.rows;
    expect([rows[1]!.barW, rows[2]!.barW]).toEqual([8, 8]);
    expect([rows[1]!.text, rows[2]!.text]).toEqual(['0.4 ms', '0 ms']);
  });

  it('layout_WhenALabelFitsNeitherInsideNorBeside_ShouldRefuseWithItsPath', () => {
    const data: TraceData = { unit: 'ms', spans: [{ name: 'A', start: 0, duration: 1000 }] };
    const result = layoutTrace(
      data,
      (t, w, s) => measure(t, w, s) * 40,
      { width: 900, height: 580 },
      never,
    );
    expect('error' in result && result.error).toMatch(
      /^data\.spans\[0\]\.name: "A" with its indent is too wide|^data\.spans\[0\]: no room to write/,
    );
  });

  it('layout_WhenThereAreTooManyRowsForTheHeight_ShouldRefuseWithTheHeightNeeded', () => {
    const spans = Array.from({ length: 14 }, (_, i) => ({ name: `s${i}`, start: i, duration: 1 }));
    const result = layoutTrace(
      { unit: 's', spans, compare: { label: 'x', total: 5 } },
      measure,
      { width: 1680, height: 400 },
      never,
    );
    expect(result).toEqual({
      error:
        'data.spans: too many for this picture: 15 rows need 550 px of height and the slot has 400. Use fewer spans or a taller slot',
    });
  });

  it('layout_WhenTheLabelFitsInsideAndTheColoursAllowIt_ShouldWriteItInsideOtherwiseBeside', () => {
    const data: TraceData = { unit: 'ms', spans: [{ name: 'A', start: 0, duration: 1000 }] };
    const inside = layoutTrace(data, measure, slot, { inside: () => true });
    const beside = layoutTrace(
      {
        ...data,
        spans: [
          { name: 'A', start: 0, duration: 1000 },
          { name: 'B', start: 0, duration: 100 },
        ],
      },
      measure,
      slot,
      { inside: (i) => i === 0 },
    );
    if (!('placed' in inside) || !('placed' in beside)) throw new Error('refused');
    expect(inside.placed.rows[0]!.place).toBe('inside');
    expect(beside.placed.rows[1]!.place).toBe('right');
  });
});

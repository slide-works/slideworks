// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { chainOf, kind, type WaterfallData } from './waterfall';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid: WaterfallData = {
  start: { label: 'January', value: 100 },
  steps: [
    { label: 'Smaller', change: -30 },
    { label: 'Bigger', change: 10 },
  ],
  end: { label: 'December' },
  better: 'down',
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('waterfall kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/waterfall.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('waterfall');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneWithItsPath', () => {
    const step = { label: 's', change: 1 };
    expect(errorsOf({ ...valid, steps: [] }).errors).toEqual(['data.steps: at least 1 item']);
    expect(errorsOf({ ...valid, steps: Array.from({ length: 9 }, () => step) }).errors).toEqual([
      'data.steps: at most 8 items',
    ]);
    expect(errorsOf({ ...valid, start: { label: 'x'.repeat(21), value: 1 } }).errors).toEqual([
      'data.start.label: at most 20 characters (got 21)',
    ]);
    expect(
      errorsOf({ ...valid, steps: [step, step, { label: 'y'.repeat(21), change: 1 }] }).errors,
    ).toEqual(['data.steps[2].label: at most 20 characters (got 21)']);
    expect(errorsOf({ ...valid, end: { label: 'z'.repeat(21) } }).errors).toEqual([
      'data.end.label: at most 20 characters (got 21)',
    ]);
    expect(errorsOf({ ...valid, unit: 'u'.repeat(9) }).errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
    ]);
  });

  it('check_WhenTheEndGivesAValueOrAKeyIsUnknownOrBetterIsMissing_ShouldRefuseIt', () => {
    expect(errorsOf({ ...valid, end: { label: 'x', value: 5 } }).errors).toEqual([
      'data.end.value: unknown field',
    ]);
    expect(errorsOf({ ...valid, extra: 1 }).errors).toEqual(['data.extra: unknown field']);
    const without: Partial<WaterfallData> = { ...valid };
    delete without.better;
    expect(errorsOf(without).errors).toEqual(['data.better: required']);
    expect(errorsOf({ ...valid, better: 'sideways' }).errors).toEqual([
      "data.better: expected one of 'up', 'down' (got 'sideways')",
    ]);
    expect(errorsOf({ ...valid, steps: [{ label: 'a', change: 'x' }] }).errors).toEqual([
      'data.steps[0].change: expected a number',
    ]);
  });
});

// The written numbers of a chain as whole counts of the last decimal, so adding them is exact.
const count = (text: string, decimals: number): bigint => {
  const body = text.replace(/[^0-9.]/g, '');
  const [whole = '0', fraction = ''] = body.split('.');
  const n = BigInt(whole + fraction.padEnd(decimals, '0').slice(0, decimals));
  return text.startsWith('−') ? -n : n;
};

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('waterfall numbers', () => {
  it('chainOf_WhenChainsAreRandom_ShouldWriteNumbersThatAddUpWithTheirSigns', () => {
    const next = seeded(7);
    for (let run = 0; run < 400; run++) {
      const magnitude = 10 ** Math.floor(next() * 9 - 2);
      const decimalsOf = Math.floor(next() * 4);
      const round = (v: number) => Number(v.toFixed(decimalsOf));
      const data: WaterfallData = {
        start: { label: 's', value: round((next() - 0.3) * magnitude) },
        steps: Array.from({ length: 1 + Math.floor(next() * 8) }, () => ({
          label: 'x',
          change: next() < 0.1 ? 0 : round((next() - 0.5) * magnitude),
        })),
        end: { label: 'e' },
        better: next() < 0.5 ? 'up' : 'down',
      };
      const chain = chainOf(data);
      const d = chain.decimals;
      let running = count(chain.totalText[0]!, d);
      data.steps.forEach((_, i) => {
        const change = count(chain.changeText[i]!, d);
        running += change;
        expect(count(chain.totalText[i + 1]!, d), `run ${run} step ${i}`).toBe(running);
        expect(chain.sign[i]).toBe(change > 0n ? 1 : change < 0n ? -1 : 0);
        if (change === 0n) {
          expect(chain.changeText[i]).toBe('0');
          expect(chain.verdict[i]).toBe('none');
        } else expect(chain.changeText[i]![0]).toBe(change > 0n ? '+' : '−');
      });
    }
  });

  it('chainOf_WhenTheValuesAreAwkward_ShouldWriteThemAsPinned', () => {
    const chain = (start: number, changes: number[], unit?: string) =>
      chainOf({
        start: { label: 's', value: start },
        steps: changes.map((change) => ({ label: 'x', change })),
        end: { label: 'e' },
        better: 'up',
        unit,
      });
    const all = {
      a: chain(0.1, [0.2]),
      b: chain(1, [0.004]),
      c: chain(2_480_000, [140, -520_000]),
      z: chain(100, [0, -30], 'ms'),
      below: chain(50, [-80, 20]),
    };
    const text = (k: keyof typeof all) => [all[k].totalText, all[k].changeText];
    expect(text('a')).toEqual([['0.1', '0.3'], ['+0.2']]);
    expect(text('b')).toEqual([['1', '1.004'], ['+0.004']]);
    expect(text('c')).toEqual([
      ['2.48M', '2.48014M', '1.96014M'],
      ['+0.00014M', '−0.52M'],
    ]);
    expect(all.z.totalUnitText).toEqual(['100 ms', '100 ms', '70 ms']);
    expect(all.z.changeText).toEqual(['0', '−30']);
    expect(all.z.verdict).toEqual(['none', 'bad']);
    expect(text('below')).toEqual([
      ['50', '−30', '−10'],
      ['−80', '+20'],
    ]);
    expect(all.below.verdict).toEqual(['bad', 'good']);
  });

  it('chainOf_WhenBetterIsDown_ShouldCallARiseBadAndAFallGood', () => {
    const base = {
      ...valid,
      steps: [
        { label: 'a', change: 5 },
        { label: 'b', change: -5 },
      ],
    };
    expect(chainOf({ ...base, better: 'up' }).verdict).toEqual(['good', 'bad']);
    expect(chainOf({ ...base, better: 'down' }).verdict).toEqual(['bad', 'good']);
  });
});

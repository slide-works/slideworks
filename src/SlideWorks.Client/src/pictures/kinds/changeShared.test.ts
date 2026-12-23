// @vitest-environment node
import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import type { DrawTokens } from '../../drawings/tokens';
import { quietColour, writeChanges } from './changeShared';

// The tokens of both surfaces, made as readDrawTokens makes them (drawings/tokens.ts).
const surfaces = (tk: Record<string, string>): Record<string, DrawTokens> => ({
  light: {
    muted: tk['muted'],
    card: tk['card'],
    accent: tk['accent'],
    accentPast: tk['accent-past'],
  } as DrawTokens,
  dark: {
    muted: tk['night-2'],
    card: mixColours(tk['night-ink']!, tk['night']!, 0.07),
    accent: tk['accent-glow'],
    accentPast: mixColours(tk['accent-glow']!, tk['night']!, 0.4),
  } as DrawTokens,
});

describe('quietColour', () => {
  for (const palette of palettes.palettes)
    for (const [surface, t] of Object.entries(surfaces(palette.tokens as Record<string, string>))) {
      it(`quietColour_When${palette.name}On${surface}_ShouldSitBackAndKeepTheSecondSeriesLouderThanTheOthers`, () => {
        const ratio = (rank: number) => contrastRatio(quietColour(t, rank), t.card);
        for (const rank of [0, 1, 2]) {
          // D17: at least 1.5:1 against the card, and quieter than the accent line.
          expect(ratio(rank)).toBeGreaterThanOrEqual(1.5);
          expect(ratio(rank)).toBeLessThan(contrastRatio(t.accent, t.card));
        }
        // D17's order: the second series is louder than the third and fourth.
        expect(ratio(0)).toBeGreaterThan(ratio(1));
        expect(ratio(1)).toBeCloseTo(ratio(2), 6);
      });
    }
});

const pair = (before: number, after: number) => ({ before, after });
const written = (pairs: ReturnType<typeof pair>[], unit?: string) => {
  const w = writeChanges(pairs, unit);
  return pairs.map((_, i) => [w.before[i], w.after[i], w.change[i]]);
};

describe('writeChanges', () => {
  it('writeChanges_WhenTheReviewExamples_ShouldWriteTheNumbersAndTheDifferenceOfTheWrittenOnes', () => {
    expect(written([pair(0.212, 0.187)], 's')).toEqual([['0.212 s', '0.187 s', '−0.025 s']]);
    expect(written([pair(2.344, 2.346)], 's')).toEqual([['2.344 s', '2.346 s', '+0.002 s']]);
    expect(written([pair(1_240_000, 1_260_000)])).toEqual([['1.24M', '1.26M', '+0.02M']]);
  });

  it('writeChanges_WhenAChangeIsTooSmallForSixDecimals_ShouldWriteZeroWithNoSignAndSignZero', () => {
    const w = writeChanges([pair(0.004, 0.002), pair(5, 5)], 's');
    expect(w.change).toEqual(['−0.002 s', '0 s']);
    expect(w.sign).toEqual([-1, 0]);
    // 100.0004 and 100.0001 differ by 0.0003: written with six decimals at most, so it stays a change.
    const tiny = writeChanges([pair(100.0000004, 100.0000001)]);
    expect(tiny.change[0]).toBe('0');
    expect(tiny.sign[0]).toBe(0);
  });

  it('writeChanges_WhenSmallAndMillionsMix_ShouldShareOneUnitAndOneNumberOfDecimals', () => {
    expect(written([pair(400_000, 1_200_000)])).toEqual([['0.4M', '1.2M', '+0.8M']]);
    // 5 is under a tenth of a thousand: plain numbers for the whole picture.
    expect(written([pair(5, 1_200_000)])).toEqual([['5', '1,200,000', '+1,199,995']]);
    expect(written([pair(5000, 1_200_000)])).toEqual([['5K', '1,200K', '+1,195K']]);
  });

  it('writeChanges_WhenNegative_ShouldUseARealMinusAndTheSignOfTheWrittenChange', () => {
    const w = writeChanges([pair(-40, -10), pair(3, -2)], '€');
    expect(w.before).toEqual(['−€40', '€3']);
    expect(w.change).toEqual(['+€30', '−€5']);
    expect(w.sign).toEqual([1, -1]);
  });

  it('writeChanges_WhenUnitsDiffer_ShouldPlaceThemAsTheChartLayoutDoes', () => {
    expect(writeChanges([pair(1, 2)], '฿').after[0]).toBe('฿2');
    expect(writeChanges([pair(1, 2)], '%').after[0]).toBe('2%');
    expect(writeChanges([pair(1, 2)], '°C').after[0]).toBe('2°C');
    expect(writeChanges([pair(1, 2)], 'min').after[0]).toBe('2 min');
  });

  it('writeChanges_WhenSeededRandomData_ShouldWriteEachChangeAsTheDifferenceOfTheWrittenNumbersAndNearTheRealOne', () => {
    let seed = 12345;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let run = 0; run < 400; run++) {
      const magnitude = 10 ** Math.floor(random() * 11 - 3);
      const pairs = Array.from({ length: 1 + Math.floor(random() * 8) }, () =>
        pair(
          Number(((random() * 2 - 0.5) * magnitude).toPrecision(1 + Math.floor(random() * 5))),
          Number(((random() * 2 - 0.5) * magnitude).toPrecision(1 + Math.floor(random() * 5))),
        ),
      );
      const w = writeChanges(pairs);
      const scale = { '': 1, K: 1e3, M: 1e6, B: 1e9 }[w.scale];
      const read = (text: string) =>
        Number(
          text
            .replace('−', '-')
            .replace(/[KMB,]/g, '')
            .replace('+', ''),
        );
      pairs.forEach((p, i) => {
        const diff = read(w.after[i]!) - read(w.before[i]!);
        expect(Math.abs(read(w.change[i]!) - diff)).toBeLessThan(
          1e-9 * Math.max(1, Math.abs(diff)),
        );
        const real = (p.after - p.before) / scale;
        const error = Math.abs(read(w.change[i]!) - real);
        const sixDecimals = w.decimals === 6;
        expect(sixDecimals || error <= 0.1 * Math.abs(real) + 1e-12).toBe(true);
        expect(w.sign[i]).toBe(Math.sign(read(w.change[i]!)));
        expect(w.change[i]).not.toMatch(/^[+−]0$/);
      });
    }
  });
});

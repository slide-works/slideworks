import type { Checker } from '../check';
import type { DrawProps, PictureKind } from '../types';
import { afterRead } from './afterRead';
import { StubPicture } from './StubPicture';

// The numbers are differences, so "no change" is 0.
export type ConfidenceIntervalData = {
  unit?: string;
  // Who or what was measured, in the plural.
  of: string;
  period: string;
  // Left out means 95.
  level?: number;
  better: 'up' | 'down';
  rows: { label: string; n: number; effect: number; low: number; high: number }[];
};

type Row = ConfidenceIntervalData['rows'][number];

const LIMIT = 1e12;

function checkRange({ effect, low, high }: Row, path: string, c: Checker) {
  if (low >= high) c.fail(path, `low must be below high (low is ${low}, high is ${high})`);
  else if (effect < low || effect > high)
    c.fail(
      path,
      `effect must lie between low and high (effect is ${effect}, low is ${low}, high is ${high})`,
    );
}

// TODO: the drawing of the confidence interval replaces this stub.
function Draw(props: DrawProps<ConfidenceIntervalData>) {
  return <StubPicture {...props} name="confidence-interval" />;
}

export const kind: PictureKind<ConfidenceIntervalData> = {
  name: 'confidence-interval',
  check(data, c) {
    const value = c.number(-LIMIT, LIMIT);
    const row = c.object({
      label: c.text(28),
      n: c.whole(1, Number.MAX_SAFE_INTEGER),
      effect: value,
      low: value,
      high: value,
    });
    const rule = c.object({
      unit: c.optional(c.text(8)),
      of: c.text(16),
      period: c.text(24),
      level: c.optional(c.number(50, 99.9)),
      better: c.oneOf(['up', 'down'] as const),
      rows: c.list(
        1,
        8,
        afterRead(row, (read, path) => checkRange(read, path, c)),
      ),
    });
    const read = c.run(rule, data);
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};

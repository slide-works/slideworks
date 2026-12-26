import { numberScale, withUnit, writeCount } from './changeShared';

// One way to write the numbers of a picture whose values stand side by side (box plot, confidence interval): one scale
// and one number of decimals for all of them, as changeShared.ts chooses them for a change.
export type ValueWriter = {
  decimals: number;
  // `unit` false leaves the unit off. `signed` puts + before a number above 0. A real minus sign is always used.
  write(value: number, options?: { unit?: boolean; signed?: boolean }): string;
};

export function valueWriter(values: readonly number[], unit?: string): ValueWriter {
  const { suffix, decimals, count } = numberScale(values);
  return {
    decimals,
    write(value, options) {
      const counted = count(value, decimals);
      const sign = options?.signed === true && counted > 0n ? '+' : '';
      const text = `${sign}${writeCount(counted, decimals, suffix, true)}`;
      return options?.unit === false ? text : withUnit(text, unit);
    },
  };
}

// What a guest typed into a guess's field, as the number it stands for.

export type ReadGuess = {
  // The number to send, or null when nothing can be.
  value: number | null;
  // Something is typed and it can't be sent: not a whole number, or outside the range.
  wrong: boolean;
};

// The Arabic thousands separator, which an Arabic keyboard types whatever the page's language.
const ARABIC_MARK = '٬';

// Every script's digits come in runs of ten from zero, so a digit's value is its place in its run.
function plainDigit(digit: string): string {
  const code = digit.codePointAt(0)!;
  let zero = code;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return String((code - zero) % 10);
}

// `marks` is a large number as the reader's language writes it: what isn't a digit in it is that language's grouping
// mark. Spaces of every kind and direction marks go wherever they are. A grouping mark is taken out only where it
// groups: before each three digits, so "1.5" in German is not 15.
export function readGuess(
  typed: string,
  marks: string,
  lowest: number,
  highest: number,
): ReadGuess {
  const text = typed.replace(/[\s\p{Cf}]/gu, '').replace(/\p{Nd}/gu, plainDigit);
  if (text === '') return { value: null, wrong: false };

  const group = marks.replace(/[\s\p{Cf}\p{Nd}]/gu, '') + ARABIC_MARK;
  // A keyboard has ' where a language writes ’.
  const groups = text.split(new RegExp(`[${group.includes('’') ? `${group}'` : group}]`, 'u'));
  const [first = '', ...rest] = groups;
  const whole =
    rest.length === 0
      ? /^[0-9]+$/.test(first)
      : /^[0-9]{1,3}$/.test(first) && rest.every((three) => /^[0-9]{3}$/.test(three));
  const value = whole ? Number(groups.join('')) : NaN;
  return value >= lowest && value <= highest
    ? { value, wrong: false }
    : { value: null, wrong: true };
}

import { CONTRAST_PAIRS } from './contrast';

// The words the editor uses for what the manifest calls by a token or a file name. The names sent
// and stored never change.

// "deep-dive-pill" read as words: "Deep-dive pill".
export const pairLabel = (name: string) => {
  const words = name.replace(/-/g, ' ').replace(/^deep dive/, 'deep-dive');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// The server's palette finding starts with the pair's token name: said in words instead.
export const pairSentence = (detail: string) =>
  detail.replace(/^([a-z0-9-]+)(?= needs )/, (name) =>
    CONTRAST_PAIRS.some((pair) => pair.name === name) ? pairLabel(name) : name,
  );

// The seven colours a person picks a look with, in the order the Palette tab shows them.
export const MAIN_COLOURS: { key: string; label: string; hint: string }[] = [
  { key: 'accent', label: 'Accent', hint: 'Highlights, headline words and rules.' },
  { key: 'accent-2', label: 'Second accent', hint: 'The other highlight colour.' },
  { key: 'ink', label: 'Text', hint: 'Text on light slides.' },
  { key: 'paper', label: 'Background', hint: 'Light slides.' },
  { key: 'card', label: 'Cards', hint: 'Cards and panels on light slides.' },
  { key: 'night', label: 'Dark slides', hint: 'Title, divider and closing slides.' },
  { key: 'dd', label: 'Deep dives', hint: 'The mark on deep-dive slides.' },
];

const WORDS: Record<string, string> = {
  muted: 'Secondary text',
  'on-accent': 'Text on accent',
  'on-dd': 'Text on deep dives',
  'dd-on-night': 'Deep dives on dark slides',
};

export const colourName = (key: string): string => {
  const main = MAIN_COLOURS.find((colour) => colour.key === key);
  if (main) return main.label;
  const words = WORDS[key] ?? key.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Longer names first, so that "extra bold" is not read as "bold".
const WEIGHTS: [RegExp, number][] = [
  [/(extra|ultra)[ _-]?light/, 200],
  [/(semi|demi)[ _-]?bold/, 600],
  [/(extra|ultra)[ _-]?bold/, 800],
  [/thin|hairline/, 100],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
  [/black|heavy/, 900],
];

// The part after the last hyphen or space, with a "Semi" or "Extra" before it and an "Italic" after
// it: a family's own name may hold a weight word ("BlackHanSans-Regular").
const STYLE_PART = /(?:[- ](?:extra|ultra|semi|demi))?[- ][^- ]+(?:[- ]italic)?$/;

// What a font file's name says about it: "Northwind-SemiBoldItalic.woff2" is 600 italic. A name that
// says nothing is read as a regular, upright file.
export function faceOfFileName(fileName: string): { weight: string; style: 'normal' | 'italic' } {
  const whole = fileName.toLowerCase().replace(/\.woff2$/, '');
  const name = STYLE_PART.exec(whole)?.[0] ?? whole;
  const written = /(?<!\d)[1-9]00(?!\d)/.exec(name)?.[0];
  const named = WEIGHTS.find(([word]) => word.test(name))?.[1];
  return {
    weight: written ?? String(named ?? 400),
    style: name.includes('italic') ? 'italic' : 'normal',
  };
}

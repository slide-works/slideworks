// The code layout's slots (K5). Field names are frozen; the server sets the limits.
import type { CalloutBlock, Emphasis } from './blocks';
import type { AssertTrue, ListsEveryKey } from './keyChecks';
import type { Reveal } from './shared';

export const CODE_LANGUAGES = [
  'csharp',
  'typescript',
  'javascript',
  'tsx',
  'json',
  'yaml',
  'sql',
  'bash',
  'python',
  'go',
  'java',
  'kotlin',
  'scala',
  'swift',
  'rust',
  'html',
  'css',
  'text',
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

// One window of code. `added` and `removed` are 1-based line numbers of `text`.
export type CodePanel = {
  text: string;
  language: CodeLanguage;
  file?: string;
  label?: string;
  added?: number[];
  removed?: number[];
};

// A run of lines to light up, 1-based and inclusive.
export type CodeFocus = { from: number; to: number };

export type CodeSlots = {
  kicker?: string;
  headline: string;
  emphasis?: Emphasis[];
  code: CodePanel;
  // Makes the slide before and after. Not allowed with `focus`.
  after?: CodePanel;
  focus?: CodeFocus[];
  reveal?: Reveal;
  callout?: CalloutBlock;
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'kicker',
  'headline',
  'emphasis',
  'code',
  'after',
  'focus',
  'reveal',
  'callout',
] as const satisfies readonly (keyof CodeSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<CodeSlots, typeof KEYS>>;

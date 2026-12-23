// The shapes the drawings share (SW-1630 C2).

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

// One side of a code window. Line numbers in `added` and `removed` count from 1.
export type CodePanel = {
  text: string;
  language: CodeLanguage;
  file?: string;
  label?: string;
  added?: number[];
  removed?: number[];
};

export type Tone = 'light' | 'dark';

// How far a drawing has got: set on the element as data-drawing (C3).
export type DrawingState = 'pending' | 'done' | 'failed';

import { withinFontLimit } from '../../../look/fontsSettled';
import type { ArchitectureData } from './types';

// The type sizes and weights of the diagram, in slide pixels. Every text is at least 20 px before the diagram is scaled
// down to its slot, and the page refuses a picture whose text ends under 20 px on screen.
export const TEXT = {
  label: { size: 26, weight: 600 },
  detail: { size: 22, weight: 400 },
  edge: { size: 22, weight: 500 },
  group: { size: 22, weight: 600 },
} as const;
export type TextRole = keyof typeof TEXT;

export type Words = { role: TextRole; text: string };

// Every text the diagram draws, with the role that sets its size and weight.
export function wordsOf(data: ArchitectureData): Words[] {
  return [
    ...(data.groups ?? []).map((g) => ({ role: 'group' as const, text: g.label })),
    ...data.nodes.flatMap((n) => [
      { role: 'label' as const, text: n.label },
      ...(n.detail === undefined ? [] : [{ role: 'detail' as const, text: n.detail }]),
    ]),
    ...data.edges.flatMap((e) =>
      e.label === undefined ? [] : [{ role: 'edge' as const, text: e.label }],
    ),
  ];
}

const fontOfRole = (family: string, role: TextRole) =>
  `${TEXT[role].weight} ${TEXT[role].size}px ${family}`;

// Asks for the face in each weight the diagram uses, with the exact text it sets in it: a face is split into files by
// script, and a file downloads only when text needs it, so a label in Cyrillic, Thai or Japanese is measured only after
// its own file has arrived. A face that fails is measured in the fallback it will be drawn in; one that never answers is
// left after the page's font limit.
export async function loadFonts(family: string, words: Words[]): Promise<void> {
  await withinFontLimit(
    Promise.allSettled(
      words.map((word) => document.fonts.load(fontOfRole(family, word.role), word.text)),
    ),
  );
}

let canvas: CanvasRenderingContext2D | null = null;

// The width of a text as the browser will set it in the face now loaded.
export function widthOf(family: string, role: TextRole, text: string): number {
  canvas ??= document.createElement('canvas').getContext('2d');
  if (canvas === null) throw new Error('a canvas to measure text on is not available');
  canvas.font = fontOfRole(family, role);
  return canvas.measureText(text).width;
}

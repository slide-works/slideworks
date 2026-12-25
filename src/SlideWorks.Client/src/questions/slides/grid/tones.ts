// The colours that tell the grid slide's ideas apart (SW-10, C7). Ideas are numbered; each of the first five also has
// its own colour, and the next three use the first colours again, marked apart.
import type { LookView, PaletteTokenKey } from '../../../api/types';
import { contrastRatio } from '../../../templates/editor/contrast';
import { colourDistance } from './colourDistance';

export type Tone = {
  // The tokens the colour and the number on it are drawn with, and the colour itself.
  token: string;
  inkToken: string;
  colour: string;
  ink: string;
};

export type IdeaTone = Tone & {
  // A sixth idea or later: hollow dots and a ringed disc, since its colour is taken.
  ringed: boolean;
  // A colour too close to the card to be seen faint: it gets a darker edge.
  faint: boolean;
};

export const TONES = 5;
// Two colours nearer than this (in Oklab) read as one across a room.
export const APART = 0.12;

// What stands in for each extra colour a template doesn't have, in this order: pairs the palette check already holds to
// 4.5 to 1. The last two are for a palette whose earlier pairs are too near one another.
const STAND_INS: [PaletteTokenKey, PaletteTokenKey][] = [
  ['dd', 'on-dd'],
  ['panel-positive', 'panel-positive-ink'],
  ['panel-inverse', 'panel-inverse-ink'],
  ['muted', 'paper'],
  ['panel-negative', 'panel-negative-ink'],
  ['accent-dark', 'card'],
];

// Five colours: the accent, the template's extra colours, then stand-ins, leaving out one too near a colour already
// taken. A palette with fewer than five far enough apart takes the ones left out after all, so there are always five.
export function tonesOf({ palette, extras }: Pick<LookView, 'palette' | 'extras'>): Tone[] {
  const tokens = palette.tokens;
  const tone = (token: PaletteTokenKey, ink: PaletteTokenKey): Tone => ({
    token,
    inkToken: ink,
    colour: tokens[token],
    ink: tokens[ink],
  });
  const own = [...extras]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, colour, ink }) => ({ token: name, inkToken: `${name}-ink`, colour, ink }));
  const tones = [tone('accent', 'on-accent'), ...own].slice(0, TONES);
  const standIns = STAND_INS.map(([token, ink]) => tone(token, ink));
  for (const standIn of standIns) {
    if (
      tones.length < TONES &&
      tones.every((taken) => colourDistance(taken.colour, standIn.colour) >= APART)
    ) {
      tones.push(standIn);
    }
  }
  const leftOut = standIns.filter((standIn) => tones.every((t) => t.token !== standIn.token));
  return [...tones, ...leftOut].slice(0, TONES);
}

export function ideaToneOf(tones: Tone[], card: string, position: number): IdeaTone {
  const tone = tones[position % TONES];
  return { ...tone, ringed: position >= TONES, faint: contrastRatio(tone.colour, card) < 2 };
}

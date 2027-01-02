import { describe, expect, it } from 'vitest';
import type { PresenterFile } from '../types';
import { filesAhead } from './filesAhead';

const file = (name: string, slides: number[], handedOut = false): PresenterFile => ({
  id: `df_${name}`,
  name,
  size: '1 KB',
  audience: true,
  note: null,
  slides,
  handedOut,
});
const names = (files: PresenterFile[], slide: number) => {
  const { now, next, inTwo } = filesAhead(files, slide);
  const of = (list: PresenterFile[]) => list.map((f) => f.name);
  return { now: of(now), next: of(next), inTwo: of(inTwo) };
};
const nothing = { now: [], next: [], inTwo: [] };

describe('filesAhead', () => {
  const canvas = [file('canvas.pdf', [45, 46])];

  it.each([
    [43, { inTwo: ['canvas.pdf'] }],
    [44, { next: ['canvas.pdf'] }],
    [45, { now: ['canvas.pdf'] }],
    [46, { now: ['canvas.pdf'] }],
    [47, {}],
  ])('lists a file for slides 45 and 46 once on slide %i', (slide, expected) => {
    expect(names(canvas, slide)).toEqual({ ...nothing, ...expected });
  });

  it('goes by the nearest slide still ahead', () => {
    expect(names([file('a', [40, 46])], 44)).toEqual({ ...nothing, inTwo: ['a'] });
  });

  it('keeps a handed-out file out of next and inTwo, and in now', () => {
    const given = [file('canvas.pdf', [45, 46], true)];

    expect(names(given, 43)).toEqual(nothing);
    expect(names(given, 44)).toEqual(nothing);
    expect(names(given, 45)).toEqual({ ...nothing, now: ['canvas.pdf'] });
  });

  it('keeps the order, and leaves out a file with no slide or one further on', () => {
    const files = [file('b', [5]), file('none', []), file('far', [8]), file('a', [5])];

    expect(names(files, 5)).toEqual({ ...nothing, now: ['b', 'a'] });
  });

  it('has only now on the last slide', () => {
    expect(names([file('a', [47]), file('b', [46])], 47)).toEqual({ ...nothing, now: ['a'] });
  });
});

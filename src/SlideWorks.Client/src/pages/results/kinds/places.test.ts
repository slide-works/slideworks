import { describe, expect, it } from 'vitest';
import type { GridAnswers, PinAnswers } from '../types';
import { layDiscs, placesOf, placeWords } from './places';

const grid: GridAnswers = {
  kind: 'grid',
  x: ['Low effort', 'High effort'],
  y: ['Low value', 'High value'],
  items: [],
};
const pin: PinAnswers = { kind: 'pin', image: 'a', alt: '', dots: [[250, 100, 3]], busiest: null };

it('placesOf_WhenPinsAreStored_ShouldMeasureFromTheTop', () => {
  expect(placesOf(pin)).toEqual([{ left: 0.25, top: 0.1 }]);
});

it('placesOf_WhenGridItemsAreStored_ShouldMeasureFromTheBottom', () => {
  const items = [
    { text: 'a', x: 250, y: 100 },
    { text: 'b', x: null, y: null },
  ];

  expect(placesOf({ ...grid, items })).toEqual([{ left: 0.25, top: 0.9 }, null]);
});

it.each<[number | null, number | null, string]>([
  [501, 499, '50 of 100 from Low effort to High effort, 50 of 100 from Low value to High value'],
  [999, 2, '100 of 100 from Low effort to High effort, 0 of 100 from Low value to High value'],
  [null, null, 'not placed'],
])('says where x %s and y %s is', (x, y, words) => {
  expect(placeWords({ text: 'a', x, y }, grid)).toBe(words);
});

it('says plain words for ends with no label', () => {
  expect(placeWords({ text: 'a', x: 900, y: 100 }, { x: ['', ''], y: ['', ''] })).toBe(
    '90 of 100 from left to right, 10 of 100 from bottom to top',
  );
});

describe('layDiscs', () => {
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  it('leaves dots with room on their spots', () => {
    const { spots, discs } = layDiscs(
      [{ left: 0, top: 0 }, null, { left: 1, top: 1 }],
      20,
      300,
      200,
    );

    expect(discs).toEqual(spots);
    expect(discs).toEqual([{ x: 12, y: 12 }, null, { x: 288, y: 188 }]);
  });

  it('moves ideas on one spot apart, and off the spot', () => {
    const { spots, discs } = layDiscs(Array(8).fill({ left: 0.9, top: 0.9 }), 24, 300, 200);

    for (const [i, disc] of discs.entries()) {
      expect(apart(disc!, spots[0]!)).toBeGreaterThanOrEqual(12 + 5);
      for (const other of discs.slice(i + 1)) {
        expect(apart(disc!, other!)).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it('makes a frame taller that has no room', () => {
    const { height, discs } = layDiscs(Array(8).fill({ left: 0.5, top: 0.5 }), 40, 60, 100);

    expect(height).toBeGreaterThan(100);
    expect(discs.every((disc) => disc !== null && disc.y <= height - 20)).toBe(true);
  });
});

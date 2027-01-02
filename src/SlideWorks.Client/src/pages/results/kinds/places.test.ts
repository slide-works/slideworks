import { describe, expect, it } from 'vitest';
import type { GridAnswers, PinAnswers } from '../types';
import { clearTop, placesOf, placeWords } from './places';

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
  [880, 120, 'High effort, Low value'],
  [100, 900, 'Low effort, High value'],
  [500, 900, 'halfway between Low effort and High effort, High value'],
  [null, null, 'not placed'],
])('says where x %s and y %s is', (x, y, words) => {
  expect(placeWords({ text: 'a', x, y }, grid)).toBe(words);
});

it('says plain words for ends with no label', () => {
  expect(placeWords({ text: 'a', x: 900, y: 100 }, { x: ['', ''], y: ['', ''] })).toBe(
    'right, bottom',
  );
});

describe('clearTop', () => {
  const box = { left: 0, top: 40, width: 50, height: 20 };

  it('stays where nothing is in the way', () => {
    expect(clearTop(box, [{ ...box, left: 60 }], 100)).toBe(40);
  });

  it('goes to the nearest free place', () => {
    expect(clearTop(box, [{ ...box, top: 30 }], 100)).toBe(50);
  });

  it('stays inside the drawing, and goes below only when there is no room', () => {
    expect(clearTop({ ...box, top: 80 }, [{ ...box, top: 80 }], 100)).toBe(60);
    expect(clearTop({ ...box, top: 0 }, [{ ...box, top: 0 }], 20)).toBe(20);
  });
});

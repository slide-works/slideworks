import { describe, expect, it } from 'vitest';
import { landedWheel, spinningWith } from '../../test-support/fixtures/wheel';
import type { Wheel } from '../types';
import {
  announcementStep,
  NOTHING_SAID,
  type Announcement,
  type WheelReading,
} from './useWheelAnnouncement';

const say = (name: string) => `Picked: ${name}`;
const SLIDE = 11;

const turning = (id: number, slide = SLIDE): WheelReading => ({
  slide,
  wheel: spinningWith(5000, undefined, id),
  spinning: true,
});
// The same wheel once its time is up, which the held state still carries.
const stood = (id: number, slide = SLIDE): WheelReading => ({
  slide,
  wheel: spinningWith(0, undefined, id),
  spinning: false,
});
const noSpin = (wheel: Wheel = landedWheel(), slide = SLIDE): WheelReading => ({
  slide,
  wheel,
  spinning: false,
});
const gone: WheelReading = { slide: SLIDE + 1, wheel: undefined, spinning: false };

// What is read out after each reading.
function heard(...readings: WheelReading[]) {
  let kept: Announcement = NOTHING_SAID;
  return readings.map((reading) => {
    kept = announcementStep(kept, reading, say);
    return kept.said?.words ?? '';
  });
}

describe('announcementStep', () => {
  it('says a spin it had while it ran, once', () => {
    expect(heard(turning(1), turning(1), stood(1), stood(1), noSpin())).toEqual([
      '',
      '',
      'Picked: Noor',
      'Picked: Noor',
      'Picked: Noor',
    ]);
  });

  it('says a spin that the server reports as over', () => {
    expect(heard(turning(1), noSpin())).toEqual(['', 'Picked: Noor']);
  });

  it('says nothing of a wheel that already stands', () => {
    expect(heard(noSpin(), stood(1))).toEqual(['', '']);
  });

  it('says the same name again after another spin', () => {
    expect(heard(turning(1), stood(1), turning(2), stood(2))).toEqual([
      '',
      'Picked: Noor',
      '',
      'Picked: Noor',
    ]);
  });

  it('says nothing once the presenter has moved on mid-spin, and not on coming back', () => {
    expect(heard(turning(1), gone, noSpin())).toEqual(['', '', '']);
  });

  it('says nothing of another slide’s wheel', () => {
    expect(heard(turning(1), noSpin(landedWheel(), SLIDE + 1))).toEqual(['', '']);
  });

  it('keeps the words as said when the names come in another language', () => {
    const translated = { ...landedWheel(), last: { index: 1, name: 'นูร์' } };

    expect(heard(turning(1), stood(1), noSpin(translated))).toEqual([
      '',
      'Picked: Noor',
      'Picked: Noor',
    ]);
  });

  it('takes the words away when the pick does', () => {
    const reset = { ...landedWheel(), last: undefined };

    expect(heard(turning(1), stood(1), noSpin(reset))).toEqual(['', 'Picked: Noor', '']);
  });

  it('hands back what it was given when nothing changes', () => {
    const watching = announcementStep(NOTHING_SAID, turning(1), say);
    const said = announcementStep(watching, stood(1), say);

    expect(announcementStep(watching, turning(1), say)).toBe(watching);
    expect(announcementStep(said, stood(1), say)).toBe(said);
    expect(announcementStep(NOTHING_SAID, noSpin(), say)).toBe(NOTHING_SAID);
  });
});

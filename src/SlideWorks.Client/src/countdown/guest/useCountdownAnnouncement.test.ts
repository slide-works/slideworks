import { describe, expect, it } from 'vitest';
import { phaseOf } from '../phase';
import type { Countdown } from '../types';
import {
  announcementStep,
  firstAnnouncement,
  type AnnouncementReading,
} from './useCountdownAnnouncement';

// One reading: the countdown's state, the seconds left, and its warning in seconds (60 unless given).
type Step = [state: Countdown['state'], seconds: number, warn?: number];

const run = (seconds: number, warn?: number): Step => ['running', seconds, warn];
const paused = (seconds: number): Step => ['paused', seconds];
const ready = (seconds: number): Step => ['ready', seconds];

function reading([state, seconds, warn = 60]: Step): AnnouncementReading {
  const warnMs = warn * 1000;
  const leftMs = seconds * 1000;
  return { phase: phaseOf({ state, warnMs }, leftMs), leftMs, warnMs };
}

// Every change of the words, in order, as a screen reader is given them.
function heard([first, ...steps]: Step[]): string[] {
  let announcement = firstAnnouncement(reading(first));
  const changes: string[] = [];
  let words = '';
  for (const step of steps) {
    const next = reading(step);
    announcement = announcementStep(announcement, next, {
      warning: `warn ${next.warnMs / 1000}`,
      zero: 'up',
    });
    const now = announcement.said?.words ?? '';
    if (now !== words) changes.push((words = now));
  }
  return changes;
}

const W = 'warn 60';
// Watched from well above the warning until it is said.
const toWarning = [run(600), run(61), run(60), run(59)];
// Watched on until "up" is said.
const toZero = [...toWarning, run(1), run(0)];
const BOTH = [W, 'up'];

const SEQUENCES: [string, Step[], string[]][] = [
  ['watched as it runs out', [...toZero, run(0)], BOTH],
  ['+ 1 min at zero', [...toZero, run(60), run(59), run(1), run(0)], [...BOTH, W, 'up']],
  ['arriving in the last minute', [run(30), run(29), run(28)], []],
  ['arriving at zero', [run(0), run(0)], []],
  ['a jump into the last minute, back, then past zero', [run(600), run(20), run(600), run(0)], []],
  [
    'a jump into the last minute, zero, + 1 min',
    [run(600), run(20), run(1), run(0), run(60)],
    ['up', W],
  ],
  ['a jump past zero, then + 1 min', [run(600), run(20), run(0), run(60)], [W]],
  ['a late state after the warning', [...toWarning, run(60.3), run(60), run(59)], [W]],
  ['a late state after zero', [...toZero, run(0.5), run(0)], BOTH],
  [
    'two late states after the warning',
    [...toWarning, run(60.3), run(61.8), run(60), run(59)],
    [W],
  ],
  ['two late states after zero', [...toZero, run(0.5), run(1.2), run(0)], BOTH],
  ['pause and resume in the last minute', [...toWarning, paused(30), run(30), run(29)], [W]],
  [
    'a late state, pause and resume after the warning',
    [...toWarning, run(60.3), paused(60.2), run(60.2), run(60), run(59)],
    [W],
  ],
  [
    'a late state, pause and resume after zero',
    [...toZero, run(0.5), paused(0.5), run(0.5), run(0)],
    BOTH,
  ],
  [
    'more time after a late state',
    [...toWarning, run(60.3), run(120), run(61), run(60)],
    [W, '', W],
  ],
  ['+ 1 min with a second left', [...toWarning, run(1), run(61), run(60)], [W, '', W]],
  [
    '+ 1 min while paused at 30 s',
    [...toWarning, paused(30), paused(90), run(90), run(60)],
    [W, '', W],
  ],
  [
    '+ 1 min at zero after a late state',
    [...toZero, run(0.5), run(0), run(60), run(59), run(1), run(0)],
    [...BOTH, W, 'up'],
  ],
  [
    '+ 1 min just above the warning, after a late state at zero',
    [...toZero, run(0.5), run(60.5), run(60), run(1), run(0)],
    [...BOTH, '', W, 'up'],
  ],
  ['zero missed, then + 1 min', [...toWarning, run(40), run(0), run(60)], [W, '', W]],
  [
    '+ 1 min while paused with 2 s left',
    [...toWarning, paused(2), paused(62), run(62), run(60)],
    [W, '', W],
  ],
  [
    '+ 1 min while paused with half a second left',
    [...toWarning, paused(0.5), paused(60.5), run(60.5), run(60)],
    [W, '', W],
  ],
  ['reset and start again', [...toZero, ready(600), run(600), run(60)], [...BOTH, '', W]],
  [
    'more time and a pause without a moment in between',
    [...toWarning, paused(59), run(59), run(58)],
    [W],
  ],
  [
    'a new countdown with less time left, and its own warning',
    [...toWarning, run(50), run(30, 10), run(11, 10), run(10, 10)],
    [W, '', 'warn 10'],
  ],
  ['- 1 min past the warning', [...toWarning, run(110), run(50)], [W, '']],
  ['- 1 min past the warning, never heard', [run(600), run(110), run(50), run(49)], []],
  [
    '- 1 min past the warning, + 1 min, then the warning',
    [run(600), run(110), run(50), run(110), run(61), run(60)],
    [W],
  ],
  [
    'a warning at 5 minutes, zero read, + 1 min: nothing until zero again',
    [
      run(600, 300),
      run(301, 300),
      run(300, 300),
      run(299, 300),
      run(1, 300),
      run(0, 300),
      run(60, 300),
      run(59, 300),
      run(1, 300),
      run(0, 300),
    ],
    ['warn 300', 'up', '', 'up'],
  ],
  ['run out while the phone reconnects', [run(5), run(3), run(1), run(0)], ['up']],
  ['the words stay through a new state in the last minute', [...toWarning, run(57)], [W]],
];

describe('announcementStep', () => {
  it.each(SEQUENCES)('Announcement_%s_ShouldBeHeardAsGiven', (_, steps, expected) => {
    expect(heard(steps)).toEqual(expected);
  });
});

// The test ids of the timer layout (SW-614 C5), mirrored by Pages/TimerSlide.cs.
export const TIMER_SLIDE_TEST_IDS = {
  // The layout's root; data-phase is the clock's phase, and it is left off without a clock
  root: 'layout-timer',
  headline: 'timer-headline',
  // The digits and the bar as one picture with one accessible name
  clock: 'timer-clock',
  // The digits, or "Time’s up"
  time: 'timer-time',
  // "Paused", under the digits
  paused: 'timer-paused',
  bar: 'timer-bar',
  // The instruction, or at zero the done line
  line: 'timer-line',
} as const;

// The test ids of the countdown ring on a slide (SW-614 C5), mirrored by Pages/SlideCountdown.cs. A slide without a
// timer, or whose countdown was cleared, has none of them.
export const SLIDE_COUNTDOWN_TEST_IDS = {
  ring: 'slide-countdown',
  // The digits, or "Time’s up"
  time: 'slide-countdown-time',
  // The line under the ring
  line: 'slide-countdown-line',
  // The timer's label, the part of the line that is cut
  label: 'slide-countdown-label',
  // "paused" or "last minute", never cut
  state: 'slide-countdown-state',
} as const;

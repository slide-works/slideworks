// The test ids of the countdown on a guest's phone. The acceptance page object (Pages/GuestCountdown.cs) mirrors every
// one of them; add an id here and there together.
export const GUEST_COUNTDOWN_TEST_IDS = {
  card: 'guest-countdown-card',
  strip: 'guest-countdown-strip',
  chip: 'guest-countdown-chip',
  label: 'guest-countdown-label',
  time: 'guest-countdown-time',
  state: 'guest-countdown-state',
  bar: 'guest-countdown-bar',
  announce: 'guest-countdown-announce',
} as const;

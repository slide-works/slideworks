// The test ids of the time limit's parts, shared by the screens of polls, questions, word clouds and open text, so each
// screen draws the same ones. None of them is there without a limit. The acceptance page objects mirror them:
// Pages/GuestClock.cs, SlideClock.cs and PresenterClock.cs.

// The clock on a guest's card.
export const GUEST_CLOCK_TEST_IDS = {
  // The whole clock, beside the card's heading
  clock: 'guest-clock',
  // "42 s"
  seconds: 'guest-clock-seconds',
  // The bar that empties
  bar: 'guest-clock-bar',
  // "10 seconds left", announced once to screen readers
  announce: 'guest-clock-announce',
  // "Your answer arrived after time ran out, so it doesn’t count."
  late: 'guest-clock-late',
  // The offline line while a clock runs, in place of the card's own
  offline: 'guest-clock-offline',
} as const;

// The ring on the big screen, top right of the slide.
export const SLIDE_CLOCK_TEST_IDS = {
  ring: 'slide-clock-ring',
  // The whole seconds in the ring
  seconds: 'slide-clock-seconds',
} as const;

// The time left in the presenter's panel and on the phone remote.
export const PRESENTER_CLOCK_TEST_IDS = {
  // "42 s left", beside the state
  left: 'presenter-clock-left',
  // "Add 10 seconds", beside Close
  add: 'presenter-clock-add',
} as const;

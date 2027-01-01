// The wheel's strip on the phone remote (SW-623 C9). A button's id follows its command.
export const WHEEL_STRIP_TEST_IDS = {
  strip: 'wheel-strip',
  fold: 'wheel-strip-fold',
  spin: 'wheel-strip-spin',
  keepIn: 'wheel-strip-keep-in',
  takeOff: 'wheel-strip-take-off',
  reset: 'wheel-strip-put-all-back',
  // "Who is on the wheel", and the list it opens, whose ticks carry the presenter panel's tick id.
  who: 'wheel-strip-who',
  ticks: 'wheel-strip-ticks',
} as const;

// The test ids of what the wheel slide draws (SW-623 C8), mirrored by Pages/SlideWheel.cs. The layout's own are in
// layouts/wheelTestIds.ts.
export const SLIDE_WHEEL_TEST_IDS = {
  // The part that turns
  turning: 'wheel-turning',
  slice: 'wheel-slice',
  // The light line round the picked slice
  outline: 'wheel-outline',
  pointer: 'wheel-pointer',
  // The count, "Spinning", or the pick
  result: 'wheel-result',
  picked: 'wheel-picked',
  before: 'wheel-before',
} as const;

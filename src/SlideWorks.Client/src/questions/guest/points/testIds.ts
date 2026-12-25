// The input of 100 points and quadratic votes on a guest's phone, mirrored by Pages/GuestPointsInput.cs. There is one of
// each per option, in written order, except the input, what is left and the announcement.
export const POINTS_INPUT_TEST_IDS = {
  input: 'points-input',
  // "35 points left" over its bar, kept in view while the card scrolls
  left: 'points-input-left',
  bar: 'points-input-bar',
  option: 'points-input-option',
  fewer: 'points-input-fewer',
  // The option's points, or its votes
  value: 'points-input-value',
  more: 'points-input-more',
  // "costs 9", in quadratic voting
  cost: 'points-input-cost',
  // "Room 41", once the answer counts
  room: 'points-input-room',
  // What a screen reader hears after a tap
  announce: 'points-input-announce',
} as const;

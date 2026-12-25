// A ranking's input on a guest's phone, mirrored by Pages/GuestRankingInput.cs.
export const RANKING_INPUT_TEST_IDS = {
  list: 'ranking-input',
  // One button per item, in written order
  item: 'ranking-input-item',
  // Its place, or the empty dashed circle
  place: 'ranking-input-place',
  // "Room: 2", once the answer counts
  room: 'ranking-input-room',
  // What a screen reader hears after a tap
  announce: 'ranking-input-announce',
} as const;

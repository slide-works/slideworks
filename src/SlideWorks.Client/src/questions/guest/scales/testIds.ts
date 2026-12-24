// The scales' input on a guest's card (questions/guest/scales), mirrored by Pages/GuestScalesInput.cs. Statements count
// from 0 in written order; a score is the number on its button.
export const SCALES_TEST_IDS = {
  input: 'scales-input',
  // What the lowest and highest scores mean, kept in view while the card scrolls
  ends: 'scales-ends',
} as const;

export const scalesStatementTestId = (statement: number) => `scales-statement-${statement}`;
export const scalesScoreTestId = (statement: number, score: number) =>
  `scales-score-${statement}-${score}`;
// "Room 3.8" beside a statement
export const scalesRoomTestId = (statement: number) => `scales-room-${statement}`;

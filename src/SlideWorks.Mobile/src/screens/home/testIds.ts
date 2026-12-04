// Test ids for the Home screen. Specs assert these, never copy. The Join a talk card's ids are in joinTestIds.ts.
export const homeTestIds = {
  root: 'home',
  signIn: 'home-sign-in',
  account: 'home-account',
  accountName: 'home-account-name',
  // The Join card with its keypad: a row when the keypad sits beside the card, a column otherwise.
  join: 'home-join',
  // Signed in on an unfolded screen: the two columns.
  columns: 'home-columns',
  leftColumn: 'home-column-left',
  rightColumn: 'home-column-right',
} as const;

// Test ids for Home's Join a talk card. Specs assert these, never copy.
export const joinCardTestIds = {
  card: 'home-join-card',
  code: 'home-join-code',
  box: (index: number) => `home-join-box-${index}`,
  key: (digit: number) => `home-join-key-${digit}`,
  delete: 'home-join-key-delete',
  scan: 'home-join-scan',
} as const;

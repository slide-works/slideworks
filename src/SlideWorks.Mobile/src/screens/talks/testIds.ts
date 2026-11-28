// Test ids for the Talks (the signed-in person's decks) screen. Specs assert these, never copy.
export const talksTestIds = {
  root: 'talks',
  loading: 'talks-loading',
  list: 'talks-list',
  row: (id: string) => `talks-row-${id}`,
  section: (key: string) => `talks-section-${key}`,
  sectionRow: (key: string, id: string) => `talks-section-row-${key}-${id}`,
  rowTitle: (id: string) => `talks-row-title-${id}`,
  rowUpdated: (id: string) => `talks-row-updated-${id}`,
  empty: 'talks-empty',
  failed: 'talks-failed',
  retry: 'talks-retry',
  account: 'talks-account',
} as const;

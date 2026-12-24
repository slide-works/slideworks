// The admin team directory page's test ids. The acceptance page object (Pages/AdminDirectoryPage.cs) mirrors every one;
// add an id here and there together.
export const ADMIN_DIRECTORY_TEST_IDS = {
  page: 'admin-directory-page',
  loading: 'admin-directory-loading',
  failed: 'admin-directory-failed',
  off: 'admin-directory-off',
  card: 'admin-directory-card',
  status: 'admin-directory-status',
  counts: 'admin-directory-counts',
  problem: 'admin-directory-problem',
  summary: 'admin-directory-summary',
  runs: 'admin-directory-runs',
  run: 'admin-directory-run',
  runMessage: 'admin-directory-run-message',
} as const;

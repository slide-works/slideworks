// The usage counts page's and notice's test ids. The acceptance page object (Pages/AdminUsagePage.cs) mirrors every one;
// add an id here and there together.
export const ADMIN_USAGE_TEST_IDS = {
  page: 'admin-usage-page',
  loading: 'admin-usage-loading',
  failed: 'admin-usage-failed',
  toggle: 'admin-usage-toggle',
  locked: 'admin-usage-locked',
  error: 'admin-usage-error',
  notice: 'usage-notice',
  noticeOk: 'usage-notice-ok',
  noticeError: 'usage-notice-error',
} as const;

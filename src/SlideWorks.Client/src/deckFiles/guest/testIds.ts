// The test ids of a guest's files. The acceptance page object (Pages/GuestFiles.cs) mirrors every one of them; add an id
// here and there together.
export const GUEST_FILE_TEST_IDS = {
  // The Files tab, its count badge and its panel.
  tab: 'guest-files-tab',
  tabBadge: 'guest-files-tab-badge',
  panel: 'guest-files-panel',
  // "For this slide", under the slide.
  card: 'guest-files-card',
  // Where focus lands, hidden from the eye, when the tab a guest was on goes and the tab bar with it: "Slide".
  slideStart: 'guest-files-slide-start',
  list: 'guest-files',
  row: 'guest-file',
  kind: 'guest-file-kind',
  name: 'guest-file-name',
  size: 'guest-file-size',
  get: 'guest-file-get',
  error: 'guest-file-error',
  retry: 'guest-files-retry',
} as const;

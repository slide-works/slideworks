// The test ids of a guest's files. The acceptance page object (Pages/GuestFiles.cs) mirrors every one of them; add an id
// here and there together.
export const GUEST_FILE_TEST_IDS = {
  list: 'guest-files',
  row: 'guest-file',
  kind: 'guest-file-kind',
  name: 'guest-file-name',
  size: 'guest-file-size',
  get: 'guest-file-get',
  error: 'guest-file-error',
  retry: 'guest-files-retry',
} as const;

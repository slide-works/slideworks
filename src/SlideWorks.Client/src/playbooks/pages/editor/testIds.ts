// The page editor's own test ids. The editor's root keeps PAGES_TEST_IDS.editorPage; the dialogs' ids are
// PAGES_TEST_IDS.visibility* (the dialog is shared with C3a and C4). The Share button and its dialog have their own in
// ../sharing/testIds.
export const PAGE_EDITOR_TEST_IDS = {
  header: 'page-editor-header',
  more: 'page-editor-more',
  renameItem: 'page-editor-rename',
  duplicateItem: 'page-editor-duplicate',
  deleteItem: 'page-editor-delete',
  form: 'page-editor-form',
  name: 'page-editor-name',
  shortName: 'page-editor-short-name',
  purpose: 'page-editor-purpose',
  text: 'page-editor-text',
  counter: 'page-editor-counter',
  save: 'page-editor-save',
  broughtOver: 'page-editor-brought-over',
  conflictCard: 'page-editor-conflict',
  loadTheirs: 'page-editor-load-theirs',
  saveMine: 'page-editor-save-mine',
  readOnlyBanner: 'page-editor-read-only',
  duplicateToMine: 'page-editor-duplicate-to-mine',
  addToPlaybookDialog: 'add-to-playbook-dialog',
  usedInCard: 'page-editor-used-in',
  aboutCard: 'page-editor-about',
} as const;

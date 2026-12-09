// Every data-testid of the Playbooks area, so specs and page objects never spell one by hand.
export const PLAYBOOKS_TEST_IDS = {
  page: 'playbooks-page',
  publicPage: 'playbook-public-page',
  shareDialog: 'playbook-share-dialog',
  editor: 'playbook-editor',
  editorHeader: 'playbook-editor-header',
  readOnlyBanner: 'playbook-read-only-banner',
  aboutCard: 'playbook-about-card',
  form: 'playbook-form',
  inputsTable: 'playbook-inputs-table',
  deleteDialog: 'playbook-delete-dialog',
} as const;

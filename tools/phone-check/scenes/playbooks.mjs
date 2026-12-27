// Playbooks, their pages, the two editors and the dialogs they open.

const playbook = async (t) => {
  await t.go(`/playbooks/${t.data.playbook}`);
  await t.id('playbook-form').waitFor();
};

const page = async (t) => {
  await t.go(`/playbooks/pages/${t.data.privatePage}`);
  await t.id('page-editor-form').waitFor();
};

export default [
  {
    name: 'list',
    async run(t) {
      await t.go('/playbooks');
      await t.id('playbook-row').first().waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'pages-list',
    async run(t) {
      await t.go('/playbooks/pages');
      await t.id('pages-row').first().waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'editor',
    async run(t) {
      await playbook(t);
      await t.shot('', { full: true });
      await t.id('playbook-name').fill('Quarterly readiness review, edited on a phone');
      await t.shot('unsaved');
    },
  },
  {
    name: 'share',
    async run(t) {
      await playbook(t);
      await t.id('playbook-share').click();
      await t.id('playbook-share-dialog').waitFor();
      await t.id('sharing-person').first().waitFor();
      await t.shot('');
    },
  },
  {
    name: 'template-dialog',
    async run(t) {
      await playbook(t);
      await t.page.getByRole('button', { name: 'Browse templates…' }).click();
      await t.id('playbook-template-dialog').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'add-page',
    async run(t) {
      await playbook(t);
      await t.page.getByRole('button', { name: '+ Add a page' }).click();
      await t.id('page-picker-list').waitFor();
      await t.shot('');
      await t.page.locator('[data-testid^="page-picker-row-"]').first().click();
      await t.shot('picked');
    },
  },
  {
    name: 'page-view',
    async run(t) {
      await playbook(t);
      await t.page
        .getByRole('button', { name: /^View / })
        .first()
        .click();
      await t.id('page-view-panel').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'delete',
    async run(t) {
      await playbook(t);
      await t.id('playbook-more').click();
      await t.shot('menu');
      await t.id('playbook-delete-item').click();
      await t.id('playbook-delete-confirm').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'new-page',
    async run(t) {
      await t.go('/playbooks/pages/new');
      await t.id('page-editor-form').waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'page-editor',
    async run(t) {
      await page(t);
      await t.shot('', { full: true });
    },
  },
  {
    name: 'page-share',
    async run(t) {
      await page(t);
      await t.id('page-share').click();
      await t.id('page-share-dialog').waitFor();
      await t.id('page-share-dialog').getByText('Loading…').waitFor({ state: 'hidden' });
      await t.shot('');
    },
  },
  {
    name: 'page-file',
    async run(t) {
      await page(t);
      await t.id('page-file-view').first().click();
      await t.id('page-file-dialog').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'preview',
    async run(t) {
      await t.go('/previews/pv_phonecheck');
      await t.id('preview-page').waitFor();
      await t.shot('', { full: true });
      await t.id('preview-open-slide').first().click();
      await t.id('preview-slide-dialog').waitFor();
      await t.shot('slide');
    },
  },
];

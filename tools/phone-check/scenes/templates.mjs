// The templates list, the template editor's tabs, layout review and a template's public page.

const editor = async (t) => {
  await t.go(`/templates/${t.data.template.id}/edit`);
  await t.id('template-editor').waitFor();
};

export default [
  {
    name: 'list',
    async run(t) {
      await t.go('/templates');
      await t.id('templates-page').waitFor();
      await t.id('template-row').first().waitFor();
      await t.shot('', { full: true });
      await t.id('new-template').click();
      await t.id('new-template-dialog').waitFor();
      await t.shot('new');
    },
  },
  {
    name: 'share',
    async run(t) {
      await t.go('/templates');
      await t.id('template-row-share').first().click();
      await t.id('template-share-dialog').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'editor',
    async run(t) {
      await editor(t);
      for (const tab of ['basics', 'fonts', 'logo-art', 'palette', 'layouts']) {
        await t.id(`template-editor-tab-${tab}`).click();
        await t.id(`template-tab-${tab}`).waitFor();
        await t.shot(tab, { full: true });
      }
    },
  },
  {
    name: 'fix',
    async run(t) {
      await editor(t);
      await t.id('template-publish-checklist').scrollIntoViewIfNeeded();
      await t.shot('checklist');
      await t.page.getByRole('link', { name: /^Fix/ }).first().click();
      await t.shot('after');
    },
  },
  {
    name: 'layout-review',
    async run(t) {
      // Stubbed: a custom layout to review is an upload of its own.
      await t.go(`/templates/${t.data.template.id}/layouts/bar-chart`);
      await t.id('layout-review-page').waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'public',
    async run(t) {
      // A shared template's link, opened by someone who isn't signed in.
      const page = await t.open(null);
      await page.goto(`${t.base}/t/${t.data.published}`);
      await page.getByTestId('template-public-name').waitFor();
      await t.shot('', { of: page, full: true });
      await page.context().close();
    },
  },
];

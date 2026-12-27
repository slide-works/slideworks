// The top bar's menu, the person's own pages, the agent and app sign-in pages and the admin pages.

const tabs = {
  models: 'admin-translations-tab-models',
  try: 'admin-translations-tab-try',
  speech: 'admin-translations-tab-speech',
  log: 'admin-translations-tab-log',
};

const simple = (name, path, testId) => ({
  name,
  async run(t) {
    await t.go(path);
    await t.id(testId).first().waitFor();
    await t.shot('', { full: true });
  },
});

export default [
  {
    name: 'menu',
    async run(t) {
      await t.go('/decks');
      await t.id('user-menu-button').click();
      await t.id('user-menu-panel').waitFor();
      await t.shot('');
      // Very large text, as a phone's own setting makes it.
      await t.page.addStyleTag({ content: 'html { font-size: 200% }' });
      await t.shot('large-text');
    },
  },
  simple('profile', '/profile', 'profile-page'),
  simple('consent', '/oauth/consent?request=phone-check', 'consent-title'),
  {
    name: 'app-sign-in',
    async run(t) {
      await t.go(
        `/app/sign-in?challenge=${'a'.repeat(43)}&state=phone-check-state&device=Northwind%20Harbour%20shared%20tablet`,
      );
      await t.page.getByRole('button').first().waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'users',
    async run(t) {
      await t.go('/admin/users');
      await t.id('admin-user-row').first().waitFor();
      await t.shot('', { full: true });
      await t.page
        .getByRole('button', { name: /^Revoke/ })
        .first()
        .click();
      await t.id('admin-revoke-confirm').waitFor();
      await t.shot('revoke', { full: true });
    },
  },
  ...Object.entries(tabs).map(([tab, testId]) =>
    simple(`translations-${tab}`, `/admin/translations?tab=${tab}`, testId),
  ),
  {
    name: 'openrouter',
    async run(t) {
      await t.go('/admin/translations');
      await t.id('admin-translations-openrouter-add').click();
      await t.id('admin-translations-openrouter-dialog').waitFor();
      await t.shot('');
    },
  },
  simple(
    'translation-log-talk',
    '/admin/translations/log/phone-check',
    'translation-log-talk-page',
  ),
  {
    name: 'directory',
    async run(t) {
      await t.go('/admin/directory');
      await t.page.getByRole('heading').first().waitFor();
      await t.shot('', { full: true });
    },
  },
];

// The decks list and everything on a deck's own page.

const deck = async (t) => {
  await t.go(`/decks/${t.data.long}`);
  await t.id('deck-title').first().waitFor();
};

export default [
  {
    name: 'list',
    async run(t) {
      await t.go('/decks');
      await t.id('decks-page').waitFor();
      await t.shot('', { full: true });
      await t.id('new-deck').click();
      await t.id('new-deck-palette').waitFor();
      await t.shot('new-deck');
    },
  },
  {
    name: 'trash',
    async run(t) {
      await t.go('/decks/trash');
      await t.id('deleted-deck-row').first().waitFor();
      await t.shot('', { full: true });
      await t.id('deck-restore').first().click();
      await t.id('deck-restore-confirm').waitFor();
      await t.shot('restore');
    },
  },
  {
    name: 'deck',
    async run(t) {
      await deck(t);
      await t.id('deck-thumb').first().waitFor();
      await t.shot('', { full: true });
    },
  },
  {
    name: 'slide',
    async run(t) {
      await deck(t);
      await t.id('deck-thumb-select').nth(1).click();
      await t.id('slide-dialog').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'present-menu',
    async run(t) {
      await deck(t);
      await t.id('present-menu').click();
      await t.page.getByRole('menu').waitFor();
      await t.shot('');
      // A computer's menu offers the QR code; once phones are told apart, a phone's menu has no such item.
      const qr = t.id('present-menu-phone');
      if (!(await qr.count())) return;
      await qr.click();
      await t.page.getByRole('dialog').waitFor();
      await t.shot('phone');
    },
  },
  {
    name: 'share',
    async run(t) {
      await deck(t);
      await t.id('deck-share').click();
      await t.id('sharing-person').first().waitFor();
      await t.shot('');
    },
  },
  {
    name: 'delete',
    async run(t) {
      await deck(t);
      await t.id('deck-delete').click();
      await t.id('deck-delete-confirm').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'activity',
    async run(t) {
      await deck(t);
      await t.id('activity-all').click();
      await t.id('activity-dialog-list').waitFor();
      await t.shot('');
      // Past the end of the list, where the audit found the dialog scrolling into nothing.
      await t.id('activity-dialog-list').hover();
      for (let i = 0; i < 8; i++) await t.page.mouse.wheel(0, 2000);
      await t.shot('scrolled');
    },
  },
];

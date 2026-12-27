import { test, expect } from '@playwright/experimental-ct-react';
import type { ActivityRow } from '../../api/types';
import { deckPage } from '../../test-support/fixtures/screens';
import { PHONE, expectDialogFits, fontsLoaded } from '../../test-support/phone';
import { ActivityFeed } from './ActivityFeed';

const agent: ActivityRow = { ...deckPage.activity[0]!, actor: 'Claude', summary: 'added a slide' };
const ada: ActivityRow = {
  actor: 'Ada Brooks',
  actorKind: 'person',
  via: 'web',
  tool: null,
  summary: 'edited slide 2',
  atLabel: '3 min ago',
  isMe: false,
  avatar: { initials: 'AB', colour: 'violet', pictureUrl: null },
};
const different = (count: number): ActivityRow[] =>
  Array.from({ length: count }, (_, index) => ({ ...agent, summary: `change ${count - index}` }));

const sizes = [
  { name: '360px', use: PHONE },
  { name: '1280px', use: { hasTouch: false, viewport: { width: 1280, height: 800 } } },
];

for (const size of sizes) {
  test.describe(size.name, () => {
    test.use(size.use);

    test(`ActivityDialog_WhenScrolledPastTheEnd_ShouldStopAtTheLastChange at ${size.name}`, async ({
      mount,
      page,
    }) => {
      await mount(<ActivityFeed rows={different(60)} />);
      await fontsLoaded(page);
      await page.getByTestId('activity-all').click();
      const dialog = page.getByTestId('activity-dialog');
      await expect(dialog.getByTestId('activity-row')).toHaveCount(60);

      await expectDialogFits(dialog, dialog.getByTestId('activity-dialog-close'));
    });
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Activity_WhenOnePersonRepeatsAChange_ShouldShowItOnceWithACount', async ({
    mount,
    page,
  }) => {
    // Four repeats, newest first, then five other changes: ten rows, six lines.
    const repeats = ['1 min ago', '2 min ago', '3 min ago', '4 min ago'].map((atLabel) => ({
      ...agent,
      atLabel,
    }));
    await mount(<ActivityFeed rows={[...repeats, ...different(5)]} />);

    const rows = page.getByTestId('deck-activity').getByTestId('activity-row');
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText('added a slide ×4');
    await expect(rows.first()).toContainText('1 min ago');
    await expect(rows.last()).toContainText('change 2');
    await expect(rows.last()).not.toContainText('×');

    await page.getByTestId('activity-all').click();
    const inDialog = page.getByTestId('activity-dialog').getByTestId('activity-row');
    await expect(inDialog).toHaveCount(6);
    await expect(inDialog.first()).toContainText('added a slide ×4');
  });

  test('Activity_WhenRepeatsFitTheCard_ShouldOfferNothingMoreToSee', async ({ mount, page }) => {
    await mount(<ActivityFeed rows={[...Array<ActivityRow>(8).fill(agent), ...different(4)]} />);

    await expect(page.getByTestId('activity-row')).toHaveCount(5);
    await expect(page.getByTestId('activity-all')).toHaveCount(0);
  });

  test('Activity_WhenTwoPeopleMakeTheSameChange_ShouldKeepBothRows', async ({ mount, page }) => {
    const rows: ActivityRow[] = [
      ada,
      { ...ada, actor: 'Alex Chen' },
      // Another Ada Brooks, with another avatar.
      { ...ada, avatar: { initials: 'AB', colour: 'slate', pictureUrl: null } },
      { ...ada, summary: 'edited slide 3' },
      ada,
    ];
    await mount(<ActivityFeed rows={rows} />);

    await expect(page.getByTestId('activity-row')).toHaveCount(5);
    await expect(page.getByTestId('deck-activity')).not.toContainText('×');
  });
});

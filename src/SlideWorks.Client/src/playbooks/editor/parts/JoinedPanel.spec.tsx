import { test, expect } from '@playwright/experimental-ct-react';
import { playbookJoined } from '../../../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../../../test-support/stubPlaybooksApi';
import { JoinedPanel } from './JoinedPanel';
import { PARTS_TEST_IDS } from './testIds';

test.describe('JoinedPanel', () => {
  test('joined panel shows the saved text and says save to see changes', async ({
    mount,
    page,
  }) => {
    const requests = await stubPlaybooksApi(page);
    const component = await mount(<JoinedPanel playbookId="pbk_1" saved={1} stale={false} />);
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedText)).toHaveText(playbookJoined.text);
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedCounts)).toHaveText('4 parts, 1 missing');
    expect(requests.filter((r) => r.call === 'joined').map((r) => r.id)).toEqual(['pbk_1']);
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedStale)).toHaveCount(0);

    await component.update(<JoinedPanel playbookId="pbk_1" saved={1} stale />);
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedStale)).toHaveText(
      'Save to see your changes here.',
    );
    // A stale draft does not read again; a save does.
    expect(requests.filter((r) => r.call === 'joined')).toHaveLength(1);
    await component.update(<JoinedPanel playbookId="pbk_1" saved={2} stale={false} />);
    await expect.poll(() => requests.filter((r) => r.call === 'joined').length).toBe(2);
  });

  test('shows the failure and retries', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      joined: [
        { status: 500, json: { error: 'boom', message: 'Could not join.' } },
        { status: 200, json: playbookJoined },
      ],
    });
    await mount(<JoinedPanel playbookId="pbk_1" saved={1} stale={false} />);
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedError)).toHaveText('Could not join.');
    await page.getByTestId(PARTS_TEST_IDS.joinedRetry).click();
    await page.getByText('What the agent reads').click();
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedText)).toBeVisible();
  });
});

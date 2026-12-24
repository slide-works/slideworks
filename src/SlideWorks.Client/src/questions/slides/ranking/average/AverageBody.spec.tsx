import { test, expect } from '@playwright/experimental-ct-react';
import { LAYOUT_SLOTS } from '../../../../test-support/fixtures/layoutSlots';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../../testIds';
import { AverageBody } from './AverageBody';

test('the body mounts', async ({ mount, page }) => {
  await mount(<AverageBody slots={LAYOUT_SLOTS.ranking} screen={null} hidden={false} />);
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
});

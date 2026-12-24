import { test, expect } from '@playwright/experimental-ct-react';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';
import { PointsBody } from './PointsBody';

test('the body mounts', async ({ mount, page }) => {
  await mount(<PointsBody slots={LAYOUT_SLOTS.points} screen={null} hidden={false} />);
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
});

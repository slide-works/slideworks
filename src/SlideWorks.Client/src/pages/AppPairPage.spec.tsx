import { test, expect } from '@playwright/experimental-ct-react';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { AppPairPage } from './AppPairPage';

test('AppPairPage_WhenOpenedInABrowser_ShouldPointAtTheApp', async ({ mount, page }) => {
  await mount(<AppPairPage />);
  const root = page.getByTestId(CAPTIONS_TEST_IDS.appPairPage);
  await expect(root).toContainText('Open the SlideWorks app and tap Scan the code on your laptop.');
  await expect(root.getByRole('link')).toHaveAttribute('href', /play\.google\.com/);
});

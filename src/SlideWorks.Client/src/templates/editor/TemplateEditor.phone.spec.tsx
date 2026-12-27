import { test, expect } from '@playwright/experimental-ct-react';
import { templateEditor } from '../../test-support/fixtures/templates';
import { openRoute } from '../../test-support/phoneRoutes';

test('a phone writes out which template tabs have checks left', async ({ mount, page }) => {
  await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 360);
  const words = page.getByTestId('template-editor-tab-words');

  await expect(words.first()).toHaveText(/: (failed|to do)\./);
  await expect(words.first()).toBeVisible();
});

test('the template editor marks the tabs whose checks are not passed', async ({ mount, page }) => {
  await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 1280);

  for (const tab of ['basics', 'fonts', 'logo-art', 'palette', 'layouts']) {
    const states = templateEditor.checklist
      .filter((row) => row.tab === tab)
      .map((row) => row.state);
    const worst = states.includes('fail') ? 'fail' : states.includes('todo') ? 'todo' : 'pass';
    await expect(
      page.locator(`#template-editor-tab-${tab}`).getByTestId('template-editor-tab-dot'),
    ).toHaveAttribute('data-state', worst);
  }
});

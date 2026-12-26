import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from './AppRoutes';
import { playbookEditor } from './test-support/fixtures/playbooks';
import { adminUsers, decksLibrary, me } from './test-support/fixtures/screens';
import { templateEditor } from './test-support/fixtures/templates';
import { stubApi } from './test-support/stubApi';
import { stubPagesApi } from './test-support/stubPagesApi';
import { stubPlaybooksApi } from './test-support/stubPlaybooksApi';
import { stubTemplatesApi } from './test-support/stubTemplatesApi';

const shots = [
  ['decks', '/decks', 360, 'tbody tr', false],
  ['templates', '/templates', 360, 'tbody tr', false],
  ['playbooks', '/playbooks', 360, 'tbody tr', false],
  ['pages', '/playbooks/pages', 360, 'tbody tr', false],
  ['people', '/admin/users', 360, 'tbody tr', false],
  ['editor', `/playbooks/${playbookEditor.id}`, 360, 'li.panel', false],
  ['menu', '/decks', 360, 'tbody tr', true],
  ['wide-menu', '/decks', 1280, 'tbody tr', true],
  ['wide-playbooks', '/playbooks', 1280, 'tbody tr', false],
  ['mid-playbooks', '/playbooks', 800, 'tbody tr', false],
  ['wide-tpl', `/templates/${templateEditor.id}/edit`, 1280, '[role=tab]', false],
] as const;

for (const [name, path, width, ready, menu] of shots) {
  test(name, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 740 });
    await stubApi(page, {
      '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 2 } },
      '/api/decks': { json: decksLibrary },
      '/api/admin/users': { json: adminUsers },
    });
    await stubTemplatesApi(page);
    await stubPlaybooksApi(page, { get: { json: { ...playbookEditor, canEdit: true, isOwner: true } } });
    await stubPagesApi(page);
    await mount(<AppRoutes />, { hooksConfig: { route: path } });
    await page.locator(ready).first().waitFor();
    if (menu) await page.getByTestId('user-menu-button').click();
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: !menu });
  });
}

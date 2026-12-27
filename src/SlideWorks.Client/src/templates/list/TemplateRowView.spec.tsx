import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { looks, me } from '../../test-support/fixtures/screens';
import { templates } from '../../test-support/fixtures/templates';
import { stubApi } from '../../test-support/stubApi';
import { stubTemplatesApi } from '../../test-support/stubTemplatesApi';
import { TEMPLATES_TEST_IDS } from '../testIds';

// SW-1856 and SW-1857: thumbnails, sharing in the decks' words, and what is waiting to be published.
test('rows say who can use a template and what is waiting', async ({ mount, page }) => {
  // The server lists a built-in under its name.
  const builtInLooks = {
    ...looks,
    templates: [{ ...looks.templates[0], ref: templates.builtIn[0].id, lockedPalette: null }],
  };
  await stubApi(page, { '/api/me': { json: me }, '/api/looks': { json: builtInLooks } });
  const [published, draft] = templates.mine;
  await stubTemplatesApi(page, {
    list: { json: { ...templates, mine: [{ ...published, draftWaiting: true }, draft] } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/templates' } });

  const rows = page.getByTestId(TEMPLATES_TEST_IDS.row);
  const row = (name: string) => rows.filter({ hasText: name });
  await expect(row(published.name).getByTestId(TEMPLATES_TEST_IDS.rowSharing)).toHaveText(
    '4 people',
  );
  await expect(row(published.name).getByTestId(TEMPLATES_TEST_IDS.rowStatus)).toHaveText(
    `Published · v${published.version} Draft of v${published.version + 1} waiting`,
  );
  await expect(row(draft.name).getByTestId(TEMPLATES_TEST_IDS.rowStatus)).toHaveText(
    'Draft · 2 checks to fix',
  );
  const builtIn = page.getByTestId(`${TEMPLATES_TEST_IDS.group}-builtIn`);
  await expect(builtIn.getByTestId(TEMPLATES_TEST_IDS.rowSharing).first()).toHaveText('Everyone');
  await expect(row(published.name).getByTestId('template-thumb')).toHaveAttribute(
    'data-state',
    'loaded',
  );
  await expect(builtIn.getByTestId('template-thumb').first()).toHaveAttribute(
    'data-state',
    'loaded',
  );
});

test('only the rows near the screen draw a slide', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me } });
  const mine = Array.from({ length: 50 }, (_, i) => ({
    ...templates.mine[0],
    id: `tpl_${i}`,
    name: `Template ${i}`,
  }));
  const requests = await stubTemplatesApi(page, { list: { json: { ...templates, mine } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/templates' } });

  await expect(page.getByTestId('template-thumb').first()).toHaveAttribute('data-state', 'loaded');
  expect(await page.getByTestId('slide-frame').count()).toBeLessThan(20);
  expect(requests.filter((r) => r.call === 'get').length).toBeLessThan(20);
});

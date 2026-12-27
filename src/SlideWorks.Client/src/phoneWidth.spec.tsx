import { test, expect } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { AppRoutes } from './AppRoutes';
import { deckPage } from './test-support/fixtures/screens';
import { PHONE, fontsLoaded, pageWidth } from './test-support/phone';
import {
  admin,
  cutOffControls,
  grouped,
  inside,
  openRoute,
  SWEEP,
} from './test-support/phoneRoutes';
import { stubApi } from './test-support/stubApi';

// No signed-in page may be wider than a phone, whatever the names in it (test-support/phoneRoutes.tsx).

test.use(PHONE);

const SIZES = [
  { name: 'At320And360Px', widths: [320, 360], height: 740 },
  { name: 'At768And800Px', widths: [768, 800], height: 1024 },
];

// Faults in the product, by test title: the case stays in, marked as failing, until it is fixed.
const fits = (size: string, route: string) =>
  `EverySignedInRoute_${size}_ShouldBeNoWiderThanTheScreen ${route}`;
const SIGN_IN = 'a long device name widens the heading (pages/DeviceSignInPage.tsx)';
const FAULTS: Record<string, string> = {
  [fits('At320And360Px', '/remote')]: 'a long title widens the live card (remote/LiveCard.tsx)',
  [fits('At320And360Px', '/app/sign-in')]: SIGN_IN,
  [fits('At768And800Px', '/app/sign-in')]: SIGN_IN,
};

for (const { name, widths, height } of SIZES) {
  for (const { route, url, ready, variant, stubs, open } of SWEEP) {
    const title = `${fits(name, route)}${variant ? ` (${variant})` : ''}`;
    test(title, async ({ mount, page }) => {
      test.fail(title in FAULTS, FAULTS[title]);
      await openRoute(mount, page, url, widths[0], true, stubs);
      // The test's own readout of the address is not part of the page.
      await page.addStyleTag({ content: '[data-testid="location"] { display: none }' });
      await page.setViewportSize({ width: widths[0], height });
      await expect(page.locator(ready).first()).toBeVisible();
      await open?.(page);
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        await fontsLoaded(page);
        await expect(page.locator(ready).first()).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expect(page.getByText('Something went wrong')).toHaveCount(0);
        await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
        expect(await pageWidth(page), `page width at ${width} px`).toBeLessThanOrEqual(width);
        expect(await cutOffControls(page), `cut off at ${width} px`).toEqual([]);
      }
    });
  }
}

// The signed-in paths of the route table, read from its source: the table is not exported. A route is signed-in when
// it, or a route above it, is drawn inside one of the gates.
function signedInPaths() {
  const file = ts.createSourceFile(
    'AppRoutes.tsx',
    readFileSync(new URL('./AppRoutes.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let table: ts.ArrayLiteralExpression | undefined;
  const find = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === 'routes')
      table = node.initializer as ts.ArrayLiteralExpression;
    else ts.forEachChild(node, find);
  };
  find(file);
  const paths: string[] = [];
  const walk = (routes: ts.ArrayLiteralExpression, above: string, gated: boolean) => {
    for (const entry of routes.elements) {
      const fields = new Map(
        (entry as ts.ObjectLiteralExpression).properties.map((property) => {
          const { name, initializer } = property as ts.PropertyAssignment;
          return [name.getText(), initializer];
        }),
      );
      const element = fields.get('element')?.getText() ?? '';
      const own = fields.get('path')?.getText().slice(1, -1);
      const path = own ? `${above}/${own.replace(/^\//, '')}` : above;
      const signedIn = gated || /<(App|SignedInGate|DeviceSignInGate)\b/.test(element);
      const children = fields.get('children') as ts.ArrayLiteralExpression | undefined;
      if (children) walk(children, path, signedIn);
      // A bare redirect is not a page.
      else if (signedIn && !element.startsWith('<Navigate')) paths.push(path);
    }
  };
  walk(table!, '', false);
  return paths;
}

test('EverySignedInRoute_WhenOneIsAdded_ShouldNeedAnEntryHere', () => {
  const swept = new Set(SWEEP.map((entry) => entry.route));
  const paths = signedInPaths();

  expect(paths.length).toBeGreaterThan(20);
  expect(paths.filter((path) => !swept.has(path))).toEqual([]);
  expect([...swept].filter((path) => !paths.includes(path))).toEqual([]);
});

for (const width of [360, 320]) {
  test(`the top bar fits a ${width} px screen at 200% text`, async ({ mount, page }) => {
    await openRoute(mount, page, '/decks', width);
    const home = page.getByRole('banner').getByRole('link', { name: 'SlideWorks' });
    const name = home.getByText('SlideWorks');
    await expect(name).toBeInViewport();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);

    await inside(page.getByTestId('user-menu-button'), width);
    expect(await page.getByRole('banner').evaluate((bar) => bar.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    // The mark alone, never a cut name: the name is there for screen readers only.
    await expect(home.locator('img')).toBeInViewport();
    await expect(name).toHaveCSS('width', '1px');
    await expect(home).toHaveAccessibleName('SlideWorks');
  });
}

test('the library tabs and the filter chips wrap on a 360 px screen at 200% text', async ({
  mount,
  page,
}) => {
  await openRoute(mount, page, '/playbooks/pages', 360);
  await expect(page.locator('table[aria-label="Pages"]')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await fontsLoaded(page);

  await inside(page.getByRole('navigation', { name: 'Playbooks' }).getByRole('link').last(), 360);
  await inside(page.getByRole('group', { name: 'Show' }).getByRole('button').last(), 360);
});

test('the wide top bar marks the section a page is in', async ({ mount, page }) => {
  await openRoute(mount, page, `/decks/${deckPage.id}`, 1280);
  const nav = page.getByRole('banner');

  await expect(nav.getByRole('link', { name: 'Decks' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Templates' })).not.toHaveAttribute('aria-current');
});

test('a preview marks Playbooks on a wide screen too', async ({ mount, page }) => {
  await openRoute(mount, page, '/previews/abc', 1280);

  await expect(page.getByRole('banner').getByRole('link', { name: 'Playbooks' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('a long deck title takes two lines at most', async ({ mount, page }) => {
  await openRoute(mount, page, '/decks', 1280);
  const title = page.getByTestId('deck-title').first();
  await expect(title).toBeVisible();

  const lines = await title.evaluate(
    (element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
  );

  expect(Math.round(lines)).toBeLessThanOrEqual(2);
});

for (const width of [360, 320]) {
  for (const text of [100, 200]) {
    test(`/decks grouped, with a family open, fits ${width} px at ${text}% text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await stubApi(page, { '/api/me': { json: admin }, '/api/decks': { json: grouped } });
      await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
      await page.addStyleTag({ content: `html { font-size: ${text}% }` });
      await fontsLoaded(page);

      await page.getByTestId('family-toggle').click();
      await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      // No title is squeezed away by the toggle and the picture beside it.
      const titles = await page
        .getByTestId('deck-title')
        .evaluateAll((all) => all.map((title) => title.getBoundingClientRect().width));
      expect(titles).toHaveLength(7);
      expect(Math.min(...titles)).toBeGreaterThan(100);
      await page.getByTestId('decks-search').fill('quarterly');
      await expect(page.getByTestId('deck-folder').first()).toBeVisible();
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);

      await page.getByTestId('row-menu-toggle').first().click();
      await inside(page.getByTestId('row-menu'), width);
    });
  }
}

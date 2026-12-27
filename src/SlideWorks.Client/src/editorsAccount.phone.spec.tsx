import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { adminTranslations } from './test-support/fixtures/adminTranslations';
import {
  PHONE,
  SMALL_PHONE,
  SIDEWAYS,
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
} from './test-support/phone';
import { openRoute, SWEEP } from './test-support/phoneRoutes';
import { ShareListHarness } from './test-support/ShareListHarness';
import { stubTeamsApi } from './test-support/stubTeamsApi';

type Mount = Parameters<typeof openRoute>[0];

// A swept route, with its stubs, once it has loaded.
async function show(
  mount: Mount,
  page: Page,
  url: string,
  width: number,
  stubs?: (page: Page) => Promise<unknown>,
) {
  const entry = SWEEP.find((swept) => swept.url === url)!;
  await openRoute(mount, page, url, width, true, stubs ?? entry.stubs);
  await expect(page.locator(entry.ready).first()).toBeVisible();
  await page.addStyleTag({ content: '[data-testid="location"] { display: none }' });
  await fontsLoaded(page);
}

const urlOf = (route: string, variant?: string) =>
  SWEEP.find((swept) => swept.route === route && swept.variant === variant)!.url;

// Each small control, by the route it is on.
const TARGETS: [name: string, url: string, width: number, selectors: string[]][] = [
  ['the top bar', urlOf('/decks'), 768, ['header a']],
  ['the admin tabs', urlOf('/admin/translations'), 360, ['nav[aria-label="Admin"] a']],
  ['the caption debug switch', urlOf('/admin/translations'), 360, ['label:has([role="switch"])']],
  [
    'the translation log switch',
    urlOf('/admin/translations', 'Translation log'),
    360,
    ['#admin-translations-panel-log label:has([role="switch"])'],
  ],
  [
    'the way back to the log',
    urlOf('/admin/translations/log/:runId'),
    360,
    ['a:text-is("Back to the log")'],
  ],
  [
    'the way back to Custom layouts',
    urlOf('/templates/:id/layouts/:name'),
    360,
    ['a:text-is("Back to Custom layouts")'],
  ],
  ['the template editor tabs', urlOf('/templates/:id/edit'), 360, ['[role="tab"]']],
  ['the avatar colours', '/profile', 360, ['[role="radio"]']],
  ['the MCP address copy button', '/profile', 360, ['button:text-is("Copy")']],
  ['the library tabs', '/playbooks/pages', 360, ['nav[aria-label="Playbooks"] a']],
  ['the page filters', '/playbooks/pages', 360, ['[aria-label="Show"] button']],
];

test.describe('on touch', () => {
  test.use(PHONE);

  for (const [name, url, width, selectors] of TARGETS) {
    test(`TouchTargets_WhenOnTouch_ShouldBeBigEnoughForAFinger ${name}`, async ({
      mount,
      page,
    }) => {
      await show(mount, page, url, width);
      for (const selector of selectors) {
        await expect(page.locator(selector).first()).toBeVisible();
        for (const target of await page.locator(selector).all()) await expectTouchSize(target);
      }
    });
  }
});

test.describe('on the smallest phone', () => {
  test.use(SMALL_PHONE);

  test('RowControls_WhenOnTouch_ShouldHaveAFingerSizedAccessThatFits', async ({ mount, page }) => {
    await stubTeamsApi(page);
    const component = await mount(<ShareListHarness />);
    const access = component.getByTestId('sharing-team-access');

    await expectTouchSize(access);
    expect(await access.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
    // The row, not the page: the test's own readout under it is wider than a phone.
    const row = component.getByTestId('sharing-team');
    for (const control of [access, row.getByTestId('sharing-team-remove')]) {
      const box = (await control.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
  });

  test('DefaultPicker_WhenAModelNameIsLong_ShouldNotWidenThePage', async ({ mount, page }) => {
    const [first, ...others] = adminTranslations.models;
    const view = {
      ...adminTranslations,
      models: [
        { ...first, displayName: 'A translation model with a very long name indeed' },
        ...others,
      ],
    };
    await show(mount, page, '/admin/translations', 320, (stubbed) =>
      stubbed.route('**/api/admin/translations', (route) => route.fulfill({ json: view })),
    );

    await expect(page.getByRole('combobox', { name: 'Default model' })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

for (const [size, touch] of [
  ['320', SMALL_PHONE],
  ['360', PHONE],
  ['740', SIDEWAYS],
] as const) {
  test.describe(`${size} px`, () => {
    test.use(touch);

    for (const route of ['/playbooks/:id', '/playbooks/pages/:id']) {
      test(`EditorHeader_WhenTheActionsWrap_ShouldWrapTogether ${route}`, async ({
        mount,
        page,
      }) => {
        await show(mount, page, urlOf(route), touch.viewport.width);
        const header = page.locator('[data-testid*="header" i]:not([data-app-header])').first();
        const buttons = header.locator('button:visible');
        await expect(buttons.filter({ hasText: 'Save' })).toBeVisible();

        const tops = new Set<number>();
        for (const button of await buttons.all()) {
          await expectTouchSize(button);
          tops.add(Math.round((await button.boundingBox())!.y));
        }
        expect([...tops]).toHaveLength(1);
        await expectNoSidewaysScroll(page);
      });
    }
  });
}

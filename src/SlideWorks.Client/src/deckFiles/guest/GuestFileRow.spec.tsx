import { test, expect } from '@playwright/experimental-ct-react';
import { GuestFileRowsHarness } from '../../test-support/GuestFileRowsHarness';
import { GUEST_FILE_TEST_IDS } from './testIds';

type Page = Parameters<Parameters<typeof test>[2]>[0]['page'];

test.use({ viewport: { width: 360, height: 640 } });

const files = [
  { id: 'df_1', name: 'exercise-4-business-model.pdf', kind: 'PDF', size: '1.2 MB' },
  { id: 'df_2', name: 'reading-list.pdf', kind: 'PDF', size: '210 KB' },
];
const handout = files[0]!;
const longName = { id: 'df_3', name: `${'a'.repeat(116)}.pdf`, kind: 'PDF', size: '84 KB' };
const LINK = '**/api/join/482913/files/df_1/link';
const DOWNLOAD = '/api/join/downloads/t1';

const inApp = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { slideWorksApp: { bridge: 1 } });
  });

function apiRequests(page: Page) {
  const seen: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.includes('/api/')) seen.push(`${request.method()} ${pathname}`);
  });
  return seen;
}

test('in a browser, Get is a download link in the phone’s language path', async ({
  mount,
  page,
}) => {
  const seen = apiRequests(page);
  // A 204 keeps the page where it is, as an attachment would.
  await page.route('**/api/**', (route) => route.fulfill({ status: 204 }));
  await mount(<GuestFileRowsHarness files={[handout]} language="th" />);

  const get = page.getByTestId(GUEST_FILE_TEST_IDS.get);
  await expect(get).toHaveAttribute('href', '/th/api/join/482913/files/df_1/content');
  await expect(get).toHaveAttribute('download', '');
  await expect(get).toHaveAccessibleName(`Get ${handout.name}`);
  // The collector sees the page's own fetches, so an empty list after the mount means the row made none.
  await page.evaluate(() => fetch('/api/probe'));
  await expect.poll(() => seen).toEqual(['GET /api/probe']);
});

test('in the app, Get asks once for a link and goes to it, however often it is pressed', async ({
  mount,
  page,
}) => {
  const seen = apiRequests(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(LINK, async (route) => {
    await held;
    await route.fulfill({ json: { url: DOWNLOAD } });
  });
  await page.route(`**${DOWNLOAD}`, (route) => route.fulfill({ status: 204 }));
  await inApp(page);
  await mount(<GuestFileRowsHarness files={[handout]} />);

  const get = page.getByTestId(GUEST_FILE_TEST_IDS.get);
  await expect(get).not.toHaveAttribute('href');
  await get.click();
  await expect(get).toHaveAttribute('aria-busy', 'true');
  await get.click({ force: true });
  // The address answers before the test ends, so its navigation is never left for the next one.
  const went = page.waitForResponse(`**${DOWNLOAD}`);
  answer();
  await went;
  await expect
    .poll(() => seen)
    .toEqual(['POST /api/join/482913/files/df_1/link', `GET ${DOWNLOAD}`]);
  await expect(get).toHaveAttribute('aria-busy', 'false');
  await expect(get).toBeFocused();
});

test('a refused link says the file is gone, and the next press asks again', async ({
  mount,
  page,
}) => {
  let asked = 0;
  await page.route(LINK, (route) => {
    asked += 1;
    return asked === 1
      ? route.fulfill({ status: 404, json: { error: 'file_not_found', message: 'x' } })
      : route.fulfill({ json: { url: DOWNLOAD } });
  });
  await page.route(`**${DOWNLOAD}`, (route) => route.fulfill({ status: 204 }));
  await inApp(page);
  await mount(<GuestFileRowsHarness files={[handout]} />);

  const get = page.getByTestId(GUEST_FILE_TEST_IDS.get);
  await get.click();
  const error = page.getByTestId(GUEST_FILE_TEST_IDS.error);
  await expect(error).toHaveText('That file is no longer available.');
  await expect(get).toBeFocused();
  const went = page.waitForResponse(`**${DOWNLOAD}`);
  await get.click();
  await went;
  await expect(error).toHaveCount(0);
  expect(asked).toBe(2);
});

test('a phone that can’t reach the talk is told so', async ({ mount, page }) => {
  await page.route(LINK, (route) => route.abort());
  await inApp(page);
  await mount(<GuestFileRowsHarness files={[handout]} />);

  await page.getByTestId(GUEST_FILE_TEST_IDS.get).click();
  await expect(page.getByTestId(GUEST_FILE_TEST_IDS.error)).toHaveText(
    'Your phone couldn’t reach the talk. Check your connection, then try again.',
  );
});

test('a Thai phone reads the button and the refusal in Thai', async ({ mount, page }) => {
  await page.route('**/api/join/482913/files/df_1/link', (route) =>
    route.fulfill({ status: 404, json: { error: 'file_not_found', message: 'x' } }),
  );
  await inApp(page);
  await mount(<GuestFileRowsHarness files={[handout]} language="th" />, {
    hooksConfig: { lang: 'th' },
  });

  const get = page.getByTestId(GUEST_FILE_TEST_IDS.get);
  await expect(get).toHaveText('รับ');
  await get.click();
  await expect(page.getByTestId(GUEST_FILE_TEST_IDS.error)).toHaveText(
    'ไฟล์นั้นไม่มีให้ดาวน์โหลดแล้ว',
  );
});

for (const lang of ['en', 'th', 'de']) {
  for (const width of [320, 360]) {
    test(`a 120-character name fits ${width} px at 200% text in ${lang}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await mount(<GuestFileRowsHarness files={[longName, handout]} />, {
        hooksConfig: { lang },
      });

      await expect(page.getByTestId(GUEST_FILE_TEST_IDS.name)).toHaveCount(2);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      for (const get of await page.getByTestId(GUEST_FILE_TEST_IDS.get).all()) {
        const box = (await get.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
      }
      // The name keeps a readable column rather than being squeezed beside the button.
      for (const name of await page.getByTestId(GUEST_FILE_TEST_IDS.name).all()) {
        expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(150);
      }
    });
  }
}

test('screenshot: two files with Get', async ({ mount, page }) => {
  await mount(<GuestFileRowsHarness files={files} />);
  await expect(page.getByTestId(GUEST_FILE_TEST_IDS.row)).toHaveCount(2);
  await expect(page).toHaveScreenshot('guest-file-rows.png');
});

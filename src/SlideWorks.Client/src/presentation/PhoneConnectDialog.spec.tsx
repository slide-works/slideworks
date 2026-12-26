import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { presenterView } from '../test-support/fixtures/presenting';
import { PhoneConnectDialog } from './PhoneConnectDialog';
import { qrPath } from './QrCode';
import type { PresentationConnection } from './types';

const PAIR_URL = 'https://slideworks.example/app/pair#code=abc123';

// Answers the pairings call, counting how often the dialog asks.
async function mockPairings(page: Page) {
  const state = { calls: 0 };
  await page.route('**/api/auth/device-sessions/pairings', (route) => {
    state.calls++;
    return route.fulfill({
      json: { pairUrl: `${PAIR_URL}${state.calls}`, expiresInSeconds: 120 },
    });
  });
  return state;
}

const phone: PresentationConnection = { clientId: 'p1', role: 'phone', label: "Sam's iPhone" };

test('open, it shows the remote url', async ({ mount, page }) => {
  const { remoteUrl } = presenterView();
  await mount(<PhoneConnectDialog remoteUrl={remoteUrl} open onClose={() => {}} />);
  await expect(page.getByTestId('phone-connect-url')).toHaveText(remoteUrl);
  // Its QR code opens the same address, without asking for a pairing code.
  const qr = page.getByTestId('phone-connect-remote-qr').locator('path');
  await expect(qr).toHaveAttribute('d', qrPath(remoteUrl).path);
});

test('PhoneConnectDialog_WhenASignInCodeShows_ShouldShowOnlyThatCodeAndKeepTheLink', async ({
  mount,
  page,
}) => {
  await mockPairings(page);
  await mount(<PhoneConnectDialog remoteUrl={presenterView().remoteUrl} open onClose={() => {}} />);
  const codes = page.getByTestId('phone-connect').locator('path');
  await expect(codes).toHaveCount(1);
  await expect(page.getByTestId('phone-connect-remote-qr')).toContainText(
    "Scan with your phone's camera",
  );

  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();

  await expect(page.getByText('Scan with the SlideWorks app')).toBeVisible();
  // The element that holds the code holds its link and nothing else: a phone journey reads its text as the link.
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toHaveText(/^\S+#code=\S+$/);
  await expect(page.getByTestId('phone-connect-remote-qr')).toHaveCount(0);
  await expect(codes).toHaveCount(1);
  await expect(page.getByTestId('phone-connect-url')).toBeVisible();
  await expect(page.getByTestId('phone-connect-copy')).toBeVisible();
});

test('closed, it renders nothing', async ({ mount, page }) => {
  await mount(
    <PhoneConnectDialog remoteUrl={presenterView().remoteUrl} open={false} onClose={() => {}} />,
  );
  await expect(page.getByTestId('phone-connect')).toHaveCount(0);
});

test('PhoneConnectDialog_WhenOpened_ShouldLeadWithSignInAndMintOnlyOnShowCode', async ({
  mount,
  page,
}) => {
  const pairings = await mockPairings(page);
  const { remoteUrl } = presenterView();
  await mount(<PhoneConnectDialog remoteUrl={remoteUrl} open onClose={() => {}} />);
  const step = page.getByTestId(CAPTIONS_TEST_IDS.phoneSignInStep);
  await expect(step).toContainText('On your phone, sign in to SlideWorks with the app or at');
  await expect(step).toContainText(`${new URL(remoteUrl).host}/remote`);
  await expect(step).toContainText('This talk shows under Presenting now.');
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toHaveCount(0);
  expect(pairings.calls).toBe(0);

  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();

  const qr = page.getByTestId(CAPTIONS_TEST_IDS.phoneQr);
  await expect(qr).toContainText(`${PAIR_URL}1`);
  const drawn = await qr.locator('path').getAttribute('d');
  expect(drawn).toBe(qrPath(`${PAIR_URL}1`).path);
  expect(pairings.calls).toBe(1);
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode)).toHaveText('Show a new code');
  await expect(page.getByTestId('phone-connect')).toContainText(
    'Each code works once, for 2 minutes. Phones signed in this way are listed on your Profile, where you can sign them out.',
  );
});

test('when the code expires, it offers a new one and shows it on request', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const pairings = await mockPairings(page);
  await mount(<PhoneConnectDialog remoteUrl={presenterView().remoteUrl} open onClose={() => {}} />);
  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toBeVisible();

  await page.clock.runFor(121_000);

  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toHaveCount(0);
  await expect(page.getByTestId('phone-connect')).toContainText('That code has expired.');
  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toContainText(`${PAIR_URL}2`);
  expect(pairings.calls).toBe(2);
});

test('when the code cannot be made, it says so and offers another try', async ({ mount, page }) => {
  await page.route('**/api/auth/device-sessions/pairings', (route) =>
    route.fulfill({ status: 500 }),
  );
  await mount(<PhoneConnectDialog remoteUrl={presenterView().remoteUrl} open onClose={() => {}} />);
  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();
  await expect(page.getByTestId('phone-connect')).toContainText("Couldn't make a code. Try again.");
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode)).toHaveText('Show a new code');
});

test('Copy puts the remote url on the clipboard', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { remoteUrl } = presenterView();
  await mount(<PhoneConnectDialog remoteUrl={remoteUrl} open onClose={() => {}} />);
  await page.getByTestId('phone-connect-copy').click();
  await expect(page.getByTestId('phone-connect-copy')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(remoteUrl);
});

test('without phones, it shows no chips and stays open', async ({ mount, page }) => {
  await mount(<PhoneConnectDialog remoteUrl={presenterView().remoteUrl} open onClose={() => {}} />);
  await expect(page.getByTestId('phone-connect-chip')).toHaveCount(0);
  await expect(page.getByTestId('phone-connect')).toBeVisible();
});

test('with phones, a chip per phone shows and the first phone to connect closes it', async ({
  mount,
  page,
}) => {
  const { remoteUrl } = presenterView();
  let closed = 0;
  const onClose = () => closed++;
  const component = await mount(
    <PhoneConnectDialog remoteUrl={remoteUrl} open onClose={onClose} phones={[]} />,
  );
  await expect(page.getByTestId('phone-connect-chip')).toHaveCount(0);
  expect(closed).toBe(0);

  await component.update(
    <PhoneConnectDialog remoteUrl={remoteUrl} open onClose={onClose} phones={[phone]} />,
  );
  await expect.poll(() => closed).toBe(1);
});

test('with a phone already connected when it opens, it shows its chip and stays open', async ({
  mount,
  page,
}) => {
  let closed = 0;
  await mount(
    <PhoneConnectDialog
      remoteUrl={presenterView().remoteUrl}
      open
      onClose={() => closed++}
      phones={[phone]}
    />,
  );
  await expect(page.getByTestId('phone-connect-chip')).toHaveText("Sam's iPhone connected");
  expect(closed).toBe(0);
});

test('screenshot: dialog with the code shown', async ({ mount, page }) => {
  await mockPairings(page);
  await mount(
    <PhoneConnectDialog
      remoteUrl={presenterView().remoteUrl}
      open
      onClose={() => {}}
      phones={[phone]}
    />,
  );
  await page.getByTestId(CAPTIONS_TEST_IDS.phoneShowCode).click();
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.phoneQr)).toBeVisible();
  await expect(page).toHaveScreenshot('phone-connect.png');
});

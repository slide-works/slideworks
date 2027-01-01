import { test, expect } from '@playwright/experimental-ct-react';
import type { Page, Route } from 'playwright/test';
import type { AdminBackupsView, BackupSettingsInput } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { AdminBackupsPage } from '../../pages/AdminBackupsPage';
import { adminBackups, adminBackupsFolder, me } from '../../test-support/fixtures/screens';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

const API = '**/api/admin/backups';
const route = { hooksConfig: { route: '/admin/backups' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };

const healthy: AdminBackupsView = { ...adminBackups, runs: adminBackups.runs.slice(1) };
const running: AdminBackupsView = {
  ...adminBackups,
  state: 'running',
  detail: 'Started just now by Sam Rivera.',
  canRun: false,
};
const notSetUp: AdminBackupsView = {
  ...adminBackups,
  state: 'notSetUp',
  detail: 'Nothing is backed up yet. Choose a destination and a passphrase, then save.',
  canRun: false,
  settings: null,
  runs: [],
};
const amazon: AdminBackupsView = {
  ...healthy,
  settings: {
    ...healthy.settings!,
    destination: {
      provider: 's3',
      s3: {
        region: 'eu-west-1',
        endpointUrl: null,
        bucket: 'example-backups',
        prefix: 'slideworks/',
        forcePathStyle: false,
        accessKeyId: 'AKIAEXAMPLE',
        hasSecretKey: true,
      },
      folder: null,
    },
  },
};

// Answers the page's own route: reads come from `view`, which a test may change, and a save is recorded.
async function serve(page: Page, view: AdminBackupsView) {
  const served = { view, reads: 0, saves: [] as BackupSettingsInput[] };
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(API, async (call: Route) => {
    if (call.request().method() === 'PUT') {
      served.saves.push(call.request().postDataJSON());
    } else {
      served.reads += 1;
    }
    await call.fulfill({ json: served.view });
  });
  return served;
}

const STATES = [
  ['ok', 'Healthy', true],
  ['running', 'Backing up', false],
  ['failing', 'Last backup failed', true],
  ['overdue', 'Overdue', true],
  ['neverRun', 'No backups yet', true],
  ['notSetUp', 'Not set up', false],
  ['locked', 'Secrets needed', false],
] as const;

for (const [state, label, canRun] of STATES) {
  test(`AdminBackups_WhenTheStateIs_${state}_ShouldShowItsPillAndSentence`, async ({
    mount,
    page,
  }) => {
    await serve(page, { ...healthy, state, canRun, detail: `The sentence for ${state}.` });
    await mount(<AdminBackupsPage />, route);

    await expect(page.getByRole('status').filter({ hasText: label })).toBeVisible();
    await expect(page.getByTestId(IDS.pill)).toHaveText(label);
    await expect(page.getByTestId(IDS.detail)).toHaveText(`The sentence for ${state}.`);
    await expect(page.getByTestId(IDS.runNow)).toBeEnabled({ enabled: canRun });
    await expect(page.getByTestId(IDS.saveFirst)).toHaveCount(state === 'notSetUp' ? 1 : 0);
  });
}

async function typePassphrase(page: Page, passphrase: string) {
  await page.getByLabel('New passphrase').fill(passphrase);
  await page.getByLabel('Type it again').fill(passphrase);
}

test('AdminBackups_WhenSavingAmazonS3_ShouldSendTheInput', async ({ mount, page }) => {
  const served = await serve(page, amazon);
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByTestId(IDS.save)).toBeDisabled();
  await page.getByLabel('Keep the last').fill('30');
  await page.getByLabel('Secret key').fill('made-up-secret');
  await typePassphrase(page, 'made up phrase ');
  await page.getByTestId(IDS.save).click();

  // The answer replaces the data and clears what was typed in the secrets.
  await expect(page.getByLabel('Secret key')).toHaveValue('');
  await expect(page.getByLabel('New passphrase')).toHaveValue('');
  await expect(page.getByTestId(IDS.save)).toBeDisabled();
  expect(served.saves).toEqual([
    {
      enabled: true,
      destination: {
        provider: 's3',
        s3: {
          region: 'eu-west-1',
          endpointUrl: null,
          bucket: 'example-backups',
          prefix: 'slideworks/',
          forcePathStyle: false,
          accessKeyId: 'AKIAEXAMPLE',
          secretKey: 'made-up-secret',
        },
        folder: null,
      },
      cron: '0 2 * * *',
      keep: 30,
      passphrase: 'made up phrase ',
    },
  ]);
});

test('AdminBackups_WhenSavingAnotherS3Service_ShouldSendItsAddressAndRegion', async ({
  mount,
  page,
}) => {
  const served = await serve(page, notSetUp);
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Service', { exact: true }).selectOption('other');
  await expect(page.getByLabel('Path-style addresses')).toBeChecked();
  await page.getByLabel('Service address').fill('http://s3.example.com');
  await expect(page.getByTestId(IDS.httpWarning)).toHaveText(
    "Keys and backups' names are sent unencrypted over http.",
  );
  await expect(page.getByLabel('Service address')).toHaveAccessibleDescription(
    "Keys and backups' names are sent unencrypted over http.",
  );
  await page.getByLabel('Signing region').fill('us-east-1');
  await page.getByLabel('Bucket').fill('example-backups');
  // What was typed for another service survives a look at the other choices.
  await page.getByLabel('Service', { exact: true }).selectOption('amazon');
  await page.getByRole('button', { name: 'Folder' }).click();
  await page.getByRole('button', { name: 'S3 bucket' }).click();
  await page.getByLabel('Service', { exact: true }).selectOption('other');
  await expect(page.getByLabel('Service address')).toHaveValue('http://s3.example.com');
  await expect(page.getByTestId(IDS.save)).toBeDisabled();
  await typePassphrase(page, 'made up');
  await page.getByTestId(IDS.save).click();

  await expect.poll(() => served.saves).toHaveLength(1);
  expect(served.saves[0].destination).toEqual({
    provider: 's3',
    s3: {
      region: 'us-east-1',
      endpointUrl: 'http://s3.example.com',
      bucket: 'example-backups',
      prefix: '',
      forcePathStyle: true,
      accessKeyId: null,
      secretKey: '',
    },
    folder: null,
  });
});

test('AdminBackups_WhenSavingAFolder_ShouldSendItsPath', async ({ mount, page }) => {
  const served = await serve(page, adminBackupsFolder);
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Folder on the server').fill('/mnt/share/other');
  await page.getByLabel('Back up on a schedule').uncheck();
  await page.getByRole('button', { name: 'Every 6 hours' }).click();
  await page.getByTestId(IDS.save).click();

  await expect.poll(() => served.saves).toHaveLength(1);
  expect(served.saves[0]).toEqual({
    enabled: false,
    destination: { provider: 'folder', s3: null, folder: { path: '/mnt/share/other' } },
    cron: '0 */6 * * *',
    keep: 14,
    passphrase: null,
  });
});

test('AdminBackups_WhenASaveIsRefused_ShouldShowTheSentenceAndKeepTheForm', async ({
  mount,
  page,
}) => {
  const error = 'Enter the secret key that goes with this access key ID.';
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(API, (call) =>
    call.request().method() === 'PUT'
      ? call.fulfill({ status: 400, json: { error } })
      : call.fulfill({ json: amazon }),
  );
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Bucket').fill('other-bucket');
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saveError)).toHaveText(error);
  await expect(page.getByTestId(IDS.saveError)).toBeFocused();
  await expect(page.getByLabel('Bucket')).toHaveValue('other-bucket');
  await expect(page.getByTestId(IDS.save)).toBeEnabled();
});

test('AdminBackups_WhileABackupRuns_ShouldReadAgainAndLeaveTheFormAlone', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const served = await serve(page, running);
  await mount(<AdminBackupsPage />, route);
  await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');
  await page.getByLabel('Bucket').fill('half-typ');

  served.view = { ...running, detail: 'Still going.' };
  await page.clock.runFor(5000);
  await expect(page.getByTestId(IDS.detail)).toHaveText('Still going.');
  await expect(page.getByLabel('Bucket')).toHaveValue('half-typ');

  served.view = healthy;
  await page.clock.runFor(5000);
  await expect(page.getByTestId(IDS.pill)).toHaveText('Healthy');
  await expect(page.getByLabel('Bucket')).toHaveValue('half-typ');
  await expect(page.getByTestId(IDS.save)).toBeEnabled();

  // Finished: no more reads.
  const reads = served.reads;
  await page.clock.runFor(20_000);
  expect(served.reads).toBe(reads);
});

test('AdminBackups_WhenAReadFailsAfterTheFirst_ShouldKeepTheForm', async ({ mount, page }) => {
  await page.clock.install();
  await serve(page, running);
  await mount(<AdminBackupsPage />, route);
  await page.getByLabel('Bucket').fill('typed');

  await page.route(API, (call) => call.abort('connectionrefused'));
  await page.clock.runFor(5000);

  await expect(page.getByTestId(IDS.cardError)).toHaveText("Can't reach SlideWorks");
  await expect(page.getByLabel('Bucket')).toHaveValue('typed');
});

test('AdminBackups_WhenClosedWhileRunning_ShouldStopReading', async ({ mount, page }) => {
  await page.clock.install();
  const served = await serve(page, running);
  const mounted = await mount(<AdminBackupsPage />, route);
  await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');
  await page.clock.runFor(5000);
  await expect.poll(() => served.reads).toBeGreaterThan(1);

  await mounted.unmount();
  const reads = served.reads;
  await page.clock.runFor(20_000);

  expect(served.reads).toBe(reads);
});

test('AdminBackups_WhenBackUpNowStartsOne_ShouldShowItRunning', async ({ mount, page }) => {
  await serve(page, healthy);
  await page.route(`${API}/run`, (call) => call.fulfill({ json: running }));
  await mount(<AdminBackupsPage />, route);

  await page.getByTestId(IDS.runNow).click();

  await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');
  await expect(page.getByTestId(IDS.runNow)).toBeDisabled();
});

test('AdminBackups_WhenBackUpNowIsRefused_ShouldSayWhyAndReadAgain', async ({ mount, page }) => {
  const error = 'A backup is already running.';
  await page.clock.install();
  const served = await serve(page, healthy);
  await page.route(`${API}/run`, (call) => {
    served.view = running;
    return call.fulfill({ status: 409, json: { error } });
  });
  await mount(<AdminBackupsPage />, route);

  await page.getByTestId(IDS.runNow).click();

  await expect(page.getByTestId(IDS.cardError)).toHaveText(error);
  await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');

  // The sentence goes with the run it was about.
  served.view = healthy;
  await page.clock.runFor(5000);
  await expect(page.getByTestId(IDS.pill)).toHaveText('Healthy');
  await expect(page.getByTestId(IDS.cardError)).toHaveCount(0);
});

test('AdminBackups_WhenTesting_ShouldSendTheDraftAndDropTheResultOnAChange', async ({
  mount,
  page,
}) => {
  await serve(page, adminBackupsFolder);
  const tested: unknown[] = [];
  await page.route(`${API}/test`, (call) => {
    tested.push(call.request().postDataJSON());
    return call.fulfill({ json: { ok: false, message: "The folder doesn't exist." } });
  });
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Folder on the server').fill('/mnt/share/typed');
  await page.getByTestId(IDS.test).click();

  await expect(page.getByTestId(IDS.testResult)).toHaveText("The folder doesn't exist.");
  expect(tested).toEqual([{ provider: 'folder', s3: null, folder: { path: '/mnt/share/typed' } }]);
  // A change elsewhere leaves it; a change of destination takes it away.
  await page.getByLabel('Keep the last').fill('3');
  await expect(page.getByTestId(IDS.testResult)).toHaveText("The folder doesn't exist.");
  await page.getByLabel('Folder on the server').fill('/mnt/share/typed-more');
  await expect(page.getByTestId(IDS.testResult)).toHaveText('');
});

test('AdminBackups_WhenALateScheduleAnswerArrives_ShouldNotShowIt', async ({ mount, page }) => {
  await serve(page, healthy);
  const words = (cron: string, text: string) => ({ cron, error: null, text, next: [] });
  const held: Route[] = [];
  const asked: string[] = [];
  await page.route(`${API}/schedule`, async (call) => {
    const { cron } = call.request().postDataJSON() as { cron: string };
    asked.push(cron);
    if (cron === '0 3 * * *') held.push(call);
    else await call.fulfill({ json: words(cron, 'At 04:00') });
  });
  await mount(<AdminBackupsPage />, route);
  await expect(page.getByTestId(IDS.cronHint)).toHaveText(
    'At 02:00. Next: tomorrow at 09:00, 2027-01-03 09:00 UTC+07.',
  );

  await page.getByLabel('Schedule (cron, UTC)').fill('0 3 * * *');
  await expect.poll(() => held).toHaveLength(1);
  await page.getByLabel('Schedule (cron, UTC)').fill('0 4 * * *');
  await expect(page.getByTestId(IDS.cronHint)).toHaveText('At 04:00.');
  const late = page.waitForResponse((response) =>
    (response.request().postData() ?? '').includes('0 3 * * *'),
  );
  await held[0].fulfill({ json: words('0 3 * * *', 'At 03:00') });
  await (await late).finished();
  // Time for the page to have handled it.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));

  await expect(page.getByTestId(IDS.cronHint)).toHaveText('At 04:00.');
  expect(asked).toEqual(['0 3 * * *', '0 4 * * *']);
});

test('AdminBackups_WhenTheScheduleIsBad_ShouldSayWhatIsWrong', async ({ mount, page }) => {
  await serve(page, adminBackupsFolder);
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByLabel('Schedule (cron, UTC)')).toHaveAccessibleDescription(
    'Enter 5 fields: minute, hour, day of month, month and day of week.',
  );
  await expect(page.getByLabel('Schedule (cron, UTC)')).toHaveAttribute('aria-invalid', 'true');
});

test('AdminBackups_WhenThePassphrasesDiffer_ShouldKeepSaveOff', async ({ mount, page }) => {
  await serve(page, healthy);
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('New passphrase').fill('one');
  await page.getByLabel('Type it again').fill('two');

  await expect(page.getByTestId(IDS.mismatch)).toHaveText("The two passphrases don't match.");
  await expect(page.getByTestId(IDS.save)).toBeDisabled();
});

test('AdminBackups_WhenLeavingWithChanges_ShouldAskFirst', async ({ mount, page }) => {
  await serve(page, healthy);
  await mount(<AppRoutes />, route);
  await page.getByLabel('Bucket').fill('typed');

  await page.getByRole('link', { name: 'Team directory' }).click();

  await expect(page.getByTestId('leave-dialog')).toContainText(
    "Your changes to this page aren't saved.",
  );
  await page.getByTestId('leave-stay').click();
  await expect(page.getByLabel('Bucket')).toHaveValue('typed');
});

test('AdminBackups_WhenThereAreRuns_ShouldSayHowEachWent', async ({ mount, page }) => {
  await serve(page, {
    ...adminBackups,
    runs: [...adminBackups.runs, { ...adminBackups.runs[0], result: 'done', by: null }],
  });
  await mount(<AdminBackupsPage />, route);

  const rows = page.getByTestId(IDS.run);
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0).getByRole('cell').nth(0)).toHaveText('just nowSam Rivera');
  await expect(rows.nth(0).getByRole('cell').nth(1)).toHaveText('Running');
  await expect(rows.nth(1).getByRole('cell')).toHaveText([
    '7 h agoScheduled',
    'Done',
    '12 s',
    '48 MB',
    '312',
    '1',
  ]);
  await expect(rows.nth(2).getByRole('cell').nth(1)).toHaveText('Failed');
  await expect(page.getByTestId(IDS.runMessage)).toHaveText([
    'The upload failed: the bucket refused it.',
  ]);
  await expect(rows.nth(3).getByRole('cell').nth(4)).toHaveText('310, 1 missing');
  await expect(rows.nth(3).getByRole('cell').nth(4)).toHaveClass(/text-warn/);
  await expect(rows.nth(1).getByRole('cell').nth(4)).not.toHaveClass(/text-warn/);
  // Muted ink, which is 5.9:1 on the panel.
  await expect(rows.nth(4)).toHaveCSS('color', 'rgb(91, 100, 116)');
  await expect(rows.nth(4).getByRole('cell').nth(1)).toHaveText('Done, deleted since');
  await expect(rows.nth(5).getByRole('cell').nth(0)).toHaveText('just nowAn admin');
});

test('AdminBackups_WhenNotAnAdmin_ShouldSayAdminsOnly', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/admin/backups': { status: 403, json: { error: 'Admins only' } },
  });
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
});

test('AdminBackups_AtPhoneWidth_ShouldScrollOnlyTheRunsSideways', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, adminBackups);
  await mount(<AdminBackupsPage />, route);
  await expect(page.getByTestId(IDS.run)).toHaveCount(5);
  await fontsLoaded(page);

  const overflow = (element: Element) => element.scrollWidth - element.clientWidth;
  expect(
    await page.getByRole('region', { name: 'Recent backups' }).evaluate(overflow),
  ).toBeGreaterThan(0);
  expect(await page.locator('html').evaluate(overflow)).toBe(0);
});

test('the app routes /admin/backups to the backups page', async ({ mount, page }) => {
  await serve(page, healthy);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.pill)).toHaveText('Healthy');
});

test('AdminBackups_WhenTheServiceAddressIsBlank_ShouldNeitherSaveNorTest', async ({
  mount,
  page,
}) => {
  await serve(page, amazon);
  const tested: unknown[] = [];
  await page.route(`${API}/test`, (call) => {
    tested.push(call.request().postDataJSON());
    return call.fulfill({ json: { ok: true, message: 'It works.' } });
  });
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Service', { exact: true }).selectOption('other');
  const address = page.getByLabel('Service address');
  for (const blank of ['', '   ']) {
    await address.fill(blank);
    await expect(address).toHaveAccessibleDescription('Enter the service address.');
    await expect(address).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId(IDS.save)).toBeDisabled();
    await expect(page.getByTestId(IDS.test)).toBeDisabled();
    await page.getByTestId(IDS.test).press('Enter');
  }

  await address.fill('https://s3.example.com');
  await expect(page.getByTestId(IDS.save)).toBeEnabled();
  await page.getByTestId(IDS.test).press('Enter');
  await expect(page.getByTestId(IDS.testResult)).toHaveText('It works.');
  expect(tested).toHaveLength(1);
});

test('AdminBackups_WhenTestingByKeyboard_ShouldKeepFocusAndAskOnce', async ({ mount, page }) => {
  await serve(page, healthy);
  const held: Route[] = [];
  await page.route(`${API}/test`, (call) => void held.push(call));
  await mount(<AdminBackupsPage />, route);
  const button = page.getByTestId(IDS.test);

  await button.press('Enter');
  await expect(button).toBeDisabled();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');

  await held[0].fulfill({ json: { ok: true, message: 'It works.' } });
  await expect(button).toBeEnabled();
  await expect(button).toBeFocused();
  expect(held).toHaveLength(1);
});

test('AdminBackups_WhenBackingUpByKeyboard_ShouldKeepFocusAndStartOnce', async ({
  mount,
  page,
}) => {
  await serve(page, healthy);
  let started = 0;
  await page.route(`${API}/run`, (call) => {
    started += 1;
    return call.fulfill({ json: running });
  });
  await mount(<AdminBackupsPage />, route);
  const button = page.getByTestId(IDS.runNow);

  await button.press('Enter');
  await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');
  await expect(button).toBeDisabled();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');

  expect(started).toBe(1);
});

test('AdminBackups_WhenSavedByKeyboard_ShouldMoveFocusToTheSavedLine', async ({ mount, page }) => {
  await serve(page, healthy);
  await mount(<AdminBackupsPage />, route);

  await page.getByLabel('Bucket').fill('other-bucket');
  await page.getByTestId(IDS.save).press('Enter');

  const saved = page.getByRole('status').filter({ hasText: 'Saved 2026-12-11' });
  await expect(saved).toBeFocused();
});

test('AdminBackups_WhenARefusalIsLong_ShouldNotCoverTheFields', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const error = 'The bucket refused the request. '.repeat(30);
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(API, (call) =>
    call.request().method() === 'PUT'
      ? call.fulfill({ status: 400, json: { error } })
      : call.fulfill({ json: amazon }),
  );
  await mount(<AdminBackupsPage />, route);
  await fontsLoaded(page);

  await page.getByLabel('Bucket').fill('other-bucket');
  await page.getByTestId(IDS.save).press('Enter');
  await expect(page.getByTestId(IDS.saveError)).toBeFocused();

  // A field at the foot of the window is what the Save bar would cover.
  const field = page.getByLabel('Keep the last');
  await field.evaluate((element) => element.scrollIntoView({ block: 'end' }));
  await field.focus();
  const covered = await field.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) !== element;
  });
  expect(covered).toBe(false);
});

test('AdminBackups_WhenTheFormHasChanges_ShouldSayARunUsesTheSavedSettings', async ({
  mount,
  page,
}) => {
  await serve(page, healthy);
  const held: Route[] = [];
  await page.route(API, (call) =>
    call.request().method() === 'PUT' ? void held.push(call) : call.fallback(),
  );
  await mount(<AdminBackupsPage />, route);
  const button = page.getByTestId(IDS.runNow);
  await expect(button).toBeEnabled();
  await expect(page.getByTestId(IDS.usesSaved)).toHaveCount(0);

  await page.getByLabel('Bucket').fill('other-bucket');
  await expect(page.getByTestId(IDS.usesSaved)).toHaveText('Uses the saved settings');
  await expect(button).toHaveAccessibleDescription('Uses the saved settings');

  await page.getByTestId(IDS.save).click();
  await expect(button).toBeDisabled();
  await held[0].fulfill({ json: healthy });
  await expect(button).toBeEnabled();
  await expect(page.getByTestId(IDS.usesSaved)).toHaveCount(0);
});

test('AdminBackups_WhenLocked_ShouldAskForTheSecretKeyAgain', async ({ mount, page }) => {
  await serve(page, { ...amazon, state: 'locked', canRun: false });
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByLabel('Secret key')).toHaveAttribute('placeholder', 'Type it again');
});

// A read that is still out when a save is answered.
async function saveWhileAReadIsOut(page: Page) {
  await page.clock.install();
  const held: Route[] = [];
  let reads = 0;
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(API, async (call) => {
    if (call.request().method() === 'PUT') await call.fulfill({ json: healthy });
    else if (++reads === 1) await call.fulfill({ json: running });
    else held.push(call);
  });
  return {
    async save() {
      await expect(page.getByTestId(IDS.pill)).toHaveText('Backing up');
      await page.clock.runFor(5000);
      await expect.poll(() => held).toHaveLength(1);
      await page.getByLabel('Bucket').fill('other-bucket');
      await page.getByTestId(IDS.save).click();
      await expect(page.getByTestId(IDS.pill)).toHaveText('Healthy');
      return held[0];
    },
  };
}

// Time for the page to have handled an answer.
const settle = (page: Page) => page.evaluate(() => new Promise(requestAnimationFrame));

test('AdminBackups_WhenAReadAnswersAfterASave_ShouldKeepWhatTheSaveAnswered', async ({
  mount,
  page,
}) => {
  const race = await saveWhileAReadIsOut(page);
  await mount(<AdminBackupsPage />, route);
  const read = await race.save();

  const answered = page.waitForEvent('requestfinished', (request) => request === read.request());
  await read.fulfill({ json: { ...running, detail: 'From before the save.' } });
  await answered;
  await page.clock.runFor(100);
  await settle(page);

  await expect(page.getByTestId(IDS.detail)).toHaveText(healthy.detail);
});

test('AdminBackups_WhenAReadFailsAfterASave_ShouldNotSayItCannotBeReached', async ({
  mount,
  page,
}) => {
  const race = await saveWhileAReadIsOut(page);
  await mount(<AdminBackupsPage />, route);
  const read = await race.save();

  const failed = page.waitForEvent('requestfailed', (request) => request === read.request());
  await read.abort('connectionrefused');
  await failed;
  await page.clock.runFor(100);
  await settle(page);

  await expect(page.getByTestId(IDS.cardError)).toHaveCount(0);
});

test('AdminBackups_WhenATestAnswersAfterTheDestinationChanged_ShouldDropIt', async ({
  mount,
  page,
}) => {
  await serve(page, adminBackupsFolder);
  const held: Route[] = [];
  await page.route(`${API}/test`, (call) => void held.push(call));
  await mount(<AdminBackupsPage />, route);

  await page.getByTestId(IDS.test).click();
  await expect.poll(() => held).toHaveLength(1);
  await page.getByLabel('Folder on the server').fill('/mnt/share/other');
  await held[0].fulfill({ json: { ok: true, message: 'It works.' } });

  await expect(page.getByTestId(IDS.test)).toBeEnabled();
  await expect(page.getByTestId(IDS.testResult)).toHaveText('');
});

test('AdminBackups_WhenHinting_ShouldSayThePassphraseLengthAndTheOtherServices', async ({
  mount,
  page,
}) => {
  await serve(page, healthy);
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByLabel('New passphrase')).toHaveAccessibleDescription(
    '12 to 256 characters.',
  );
  await expect(page.getByLabel('Service', { exact: true })).toHaveAccessibleDescription(
    'Choose Another S3 service for MinIO, Cloudflare R2 and the like.',
  );
});

// The Save bar sticks to the foot of the window: a window as tall as the page draws it where it belongs.
async function showWholePage(page: Page) {
  await fontsLoaded(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
}

test('screenshot: admin backups set up', async ({ mount, page }) => {
  await serve(page, healthy);
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByTestId(IDS.run)).toHaveCount(4);
  await showWholePage(page);
  await expect(page).toHaveScreenshot('admin-backups-set-up.png', { fullPage: true });
});

test('screenshot: admin backups not set up with a folder chosen', async ({ mount, page }) => {
  await serve(page, notSetUp);
  await mount(<AdminBackupsPage />, route);

  await page.getByRole('button', { name: 'Folder' }).click();
  await page.getByRole('button', { name: 'Folder' }).blur();
  await expect(page.getByLabel('Folder on the server')).toBeVisible();
  await showWholePage(page);
  await expect(page).toHaveScreenshot('admin-backups-not-set-up.png', { fullPage: true });
});

test('screenshot: admin backups at 360 px', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, healthy);
  await mount(<AdminBackupsPage />, route);

  await expect(page.getByTestId(IDS.run)).toHaveCount(4);
  await showWholePage(page);
  await expect(page).toHaveScreenshot('admin-backups-phone.png', { fullPage: true });
});

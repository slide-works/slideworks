import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { LeaveHarness } from './testing/LeaveHarness';
import { Thrower } from './testing/Thrower';

const atEditor = { hooksConfig: { route: '/edit' } };

const send = (page: Page, name: string, detail?: string) =>
  page.evaluate(
    ([name, detail]) => window.dispatchEvent(new CustomEvent(name!, { detail })),
    [name, detail],
  );

// The browser asks only after the person has done something on the page, which typing is.
const type = (page: Page, text = 'Quarterly') => page.getByLabel('Name').pressSequentially(text);

// Whether the browser asked before a reload, or let the page go. A question is dismissed, so the page stays.
async function reloadAsks(page: Page): Promise<boolean> {
  const asked = page.waitForEvent('dialog').then(async (dialog) => {
    const type = dialog.type();
    await dialog.dismiss();
    return type === 'beforeunload';
  });
  const reloaded = page.waitForEvent('load').then(() => false);
  // Whichever does not happen is still waiting when the test ends, which rejects it.
  asked.catch(() => {});
  reloaded.catch(() => {});
  // A page that is let go can take the evaluate with it.
  await page.evaluate(() => window.location.reload()).catch(() => {});
  return Promise.race([asked, reloaded]);
}

test('LeaveGuard_WhenALinkIsTappedWithUnsavedText_ShouldAskFirst', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('link', { name: 'Another page' }).click();

  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(dialog).toHaveAccessibleDescription("Your changes to this playbook aren't saved.");
  await expect(page.getByTestId('leave-stay')).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText('/edit');

  await page.getByTestId('leave-go').click();

  await expect(page.getByTestId('location')).toHaveText('/other');
  await expect(dialog).toBeHidden();
});

test('LeaveGuard_WhenStayIsChosen_ShouldKeepTheAddressTheTextAndTheFocus', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  const link = page.getByRole('link', { name: 'Another page' });

  await link.click();
  await page.getByTestId('leave-stay').click();

  await expect(page.getByTestId('leave-dialog')).toBeHidden();
  await expect(page.getByTestId('location')).toHaveText('/edit');
  await expect(page.getByLabel('Name')).toHaveValue('Quarterly');
  await expect(link).toBeFocused();

  // Esc does the same, and the next move asks again.
  await link.press('Enter');
  await expect(page.getByTestId('leave-dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByTestId('leave-dialog')).toBeHidden();
  await expect(page.getByTestId('location')).toHaveText('/edit');
  await expect(link).toBeFocused();
});

test('LeaveGuard_WhenBackIsPressed_ShouldAskAndGoBackOnlyOnLeave', async ({ mount, page }) => {
  await mount(<LeaveHarness />);
  await page.getByRole('link', { name: 'Open the editor' }).click();
  await type(page);

  await page.getByTestId('history-back').click();
  await page.getByTestId('leave-stay').click();
  await expect(page.getByTestId('location')).toHaveText('/edit');
  await expect(page.getByLabel('Name')).toHaveValue('Quarterly');

  await page.getByTestId('history-back').click();
  await page.getByTestId('leave-go').click();

  await expect(page.getByTestId('location')).toHaveText('/');
});

test('LeaveGuard_WhenOnlyTheSearchChanges_ShouldNotAsk', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('button', { name: 'Change the search' }).click();
  await expect(page.getByTestId('location')).toHaveText('/edit?tab=two');
  await page.getByRole('button', { name: 'Change the hash' }).click();
  await expect(page.getByTestId('location')).toContainText('#part');
  await page.getByRole('button', { name: 'Replace the state' }).click();
  await expect(page.getByTestId('state')).toHaveText('"new"');

  await expect(page.getByTestId('leave-dialog')).toBeHidden();
  await expect(page.getByLabel('Name')).toHaveValue('Quarterly');
});

test('LeaveGuard_WhenTheAppLeavesByItself_ShouldNotAsk', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('button', { name: 'Delete' }).click();

  await expect(page.getByTestId('location')).toHaveText('/deleted');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('LeaveGuard_WhenASecondMoveComesWhileAsking_ShouldAskOnceAndTakeTheLast', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('link', { name: 'Another page' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();

  await send(page, 'harness:go', '/second');
  await expect(page.getByTestId('leave-dialog')).toHaveCount(1);
  await expect(page.getByTestId('location')).toHaveText('/edit');
  await page.getByTestId('leave-go').click();

  await expect(page.getByTestId('location')).toHaveText('/second');
});

test('LeaveGuard_WhenTheSaveFinishesWhileAsking_ShouldCloseTheDialogAndGo', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('link', { name: 'Another page' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();

  await send(page, 'harness:saved');

  await expect(page.getByTestId('location')).toHaveText('/other');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('LeaveGuard_WhenThePageReloadsWithUnsavedText_ShouldLetTheBrowserAsk', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  expect(await reloadAsks(page)).toBe(true);
  await expect(page.getByLabel('Name')).toHaveValue('Quarterly');
});

test('LeaveGuard_WhenASaveIsRunning_ShouldLetOnlyTheBrowserAsk', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await send(page, 'harness:saved');
  await send(page, 'harness:saving');

  expect(await reloadAsks(page)).toBe(true);
  await page.getByRole('link', { name: 'Another page' }).click();

  await expect(page.getByTestId('location')).toHaveText('/other');
});

test('AskToLeave_WhenNothingIsUnsaved_ShouldResolveTrueWithoutADialog', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);

  await page.getByRole('button', { name: 'Ask' }).click();

  await expect(page.getByTestId('answers')).toHaveText('true');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('AskToLeave_WhenStayIsChosen_ShouldResolveFalse', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('button', { name: 'Ask' }).click();
  await page.getByTestId('leave-stay').click();

  await expect(page.getByTestId('answers')).toHaveText('false');
  await expect(page.getByRole('button', { name: 'Ask' })).toBeFocused();
});

test('AskToLeave_WhenLeaveIsChosen_ShouldNotAskAboutTheMoveThatFollows', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByTestId('leave-go').click();

  await expect(page.getByTestId('location')).toHaveText('/signin');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('AskToLeave_WhenTheMoveIsOutsideTheApp_ShouldNotAskAgain', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);

  await page.getByRole('button', { name: 'Ask' }).click();
  await page.getByTestId('leave-go').click();
  await expect(page.getByTestId('answers')).toHaveText('true');

  expect(await reloadAsks(page)).toBe(false);
});

// Sign-out whose call fails: askToLeave is answered with "Leave" and nothing is navigated.
async function leaveWithoutMoving(page: Page) {
  await page.getByRole('button', { name: 'Sign out, failing' }).click();
  await page.getByTestId('leave-go').click();
  await expect(page.getByTestId('answers')).toHaveText('true');
}

test('AskToLeave_WhenTheMoveNeverHappens_ShouldAskAgainNextTime', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await leaveWithoutMoving(page);
  await send(page, 'harness:askagain');

  await page.getByRole('link', { name: 'Another page' }).click();

  await expect(page.getByTestId('leave-dialog')).toBeVisible();
  await expect(page.getByTestId('location')).toHaveText('/edit');
});

test('AskToLeave_WhenBackFollowsAFailedMove_ShouldAsk', async ({ mount, page }) => {
  await mount(<LeaveHarness />);
  await page.getByRole('link', { name: 'Open the editor' }).click();
  await type(page);
  await leaveWithoutMoving(page);
  await send(page, 'harness:askagain');

  await page.getByTestId('history-back').click();

  await expect(page.getByTestId('leave-dialog')).toBeVisible();
  await expect(page.getByTestId('location')).toHaveText('/edit');
});

test('AskToLeave_WhenLeaveIsDoubleTapped_ShouldNotAskAboutTheLaterMove', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('button', { name: 'Ask' }).click();
  await page.getByTestId('leave-go').dblclick();
  await expect(page.getByTestId('answers')).toHaveText('true');

  // The move comes when the call it waited for is back.
  await send(page, 'harness:go', '/signin');

  await expect(page.getByTestId('location')).toHaveText('/signin');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('AskToLeave_WhenThePageIsTappedBeforeTheMove_ShouldNotAskAboutIt', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await leaveWithoutMoving(page);

  await page.mouse.click(600, 500);
  await page.keyboard.press('Shift');
  await send(page, 'harness:go', '/signin');

  await expect(page.getByTestId('location')).toHaveText('/signin');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('AskToLeave_WhenAskedAgainAfterAFailedMove_ShouldGuardEveryWayOut', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />);
  await page.getByRole('link', { name: 'Open the editor' }).click();
  await type(page);
  await leaveWithoutMoving(page);
  await send(page, 'harness:askagain');

  expect(await reloadAsks(page)).toBe(true);
  const ways = [
    () => page.getByRole('link', { name: 'Another page' }).click(),
    () => page.getByTestId('history-back').click(),
    () => send(page, 'harness:go', '/second'),
  ];
  for (const way of ways) {
    await way();
    await page.getByTestId('leave-stay').click();
    await expect(page.getByTestId('leave-dialog')).toBeHidden();
    await expect(page.getByTestId('location')).toHaveText('/edit');
  }
});

test('AskAgain_WhenTheGuardIsAlreadyOn_ShouldChangeNothing', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();

  await send(page, 'harness:askagain');

  // The open question stays open, and its answer still counts for the move that follows.
  await expect(page.getByTestId('leave-dialog')).toBeVisible();
  await expect(page.getByTestId('answers')).toHaveText('');
  await page.getByTestId('leave-go').click();
  await expect(page.getByTestId('answers')).toHaveText('true');
  await send(page, 'harness:go', '/signin');
  await expect(page.getByTestId('location')).toHaveText('/signin');
});

test('AskToLeave_WhenTheEditorThatAnsweredIsGone_ShouldLeaveTheNextOneGuarded', async ({
  mount,
  page,
}) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await leaveWithoutMoving(page);
  await send(page, 'harness:unmount');
  await expect(page.getByLabel('Name')).toBeHidden();
  await send(page, 'harness:mount');
  await type(page);

  await page.getByRole('link', { name: 'Another page' }).click();

  await expect(page.getByTestId('leave-dialog')).toBeVisible();
  await expect(page.getByTestId('location')).toHaveText('/edit');
});

test('AskToLeave_WhenTheSaveFinishesWhileAsking_ShouldResolveTrue', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();

  await send(page, 'harness:saved');

  await expect(page.getByTestId('answers')).toHaveText('true');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
  await expect(page.getByTestId('location')).toHaveText('/edit');
});

test('LeaveGuard_WhenTheTextIsSaved_ShouldNotLetTheBrowserAsk', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await send(page, 'harness:saved');
  await expect(page.getByLabel('Name')).toHaveAttribute('data-unsaved', 'false');

  expect(await reloadAsks(page)).toBe(false);
});

test('AskToLeave_WhenTheEditorUnmounts_ShouldResolveTrue', async ({ mount, page }) => {
  await mount(<LeaveHarness />, atEditor);
  await type(page);
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();

  await send(page, 'harness:unmount');

  await expect(page.getByTestId('answers')).toHaveText('true');
  await expect(page.getByTestId('leave-dialog')).toBeHidden();
});

test('App_WhenAPageThrows_ShouldOfferAReload', async ({ mount, page }) => {
  await mount(<Thrower />);

  await expect(page.getByRole('alert')).toHaveText('Something went wrong.');
  await expect(page.getByText('Unexpected Application Error')).toBeHidden();

  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Reload' }).click();
  await reloaded;
});

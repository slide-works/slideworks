import { test, expect } from '@playwright/experimental-ct-react';
import { ShareListHarness } from '../../test-support/ShareListHarness';
import { stubTeamsApi } from '../../test-support/stubTeamsApi';

// How to mount ShareList: stub the teams calls, mount the harness, and read what a Save would send.
test('ShareList_WhenATeamIsListed_ShouldChangeItsAccessAndRemoveIt', async ({ mount, page }) => {
  await stubTeamsApi(page);
  const component = await mount(<ShareListHarness />);
  const request = component.getByTestId('share-list-request');

  const team = component.getByTestId('sharing-team');
  await expect(team.getByTestId('sharing-team-name')).toHaveText('Payments platform');
  await expect(team.getByTestId('sharing-team-count')).toHaveText('14 people');
  await expect(
    component.getByRole('list', { name: 'People and teams on this playbook' }),
  ).toBeVisible();

  await team.getByLabel('Access for Payments platform').selectOption('write');
  await expect(request).toContainText('"teams":[{"id":"grp_Pm4tQx8Vn2Ra","access":"write"}]');

  await team.getByRole('button', { name: 'Remove Payments platform' }).click();
  await expect(component.getByTestId('sharing-team')).toHaveCount(0);
  await expect(request).toContainText('"teams":[]');
  await expect(component.getByTestId('sharing-email-input')).toBeFocused();
});

test('ShareList_WhenAPageEmailIsPartial_ShouldNameThePageAndSendNothing', async ({
  mount,
  page,
}) => {
  await stubTeamsApi(page);
  const component = await mount(<ShareListHarness noun="page" />);

  await component.getByTestId('sharing-email-input').fill('kai@team');

  await expect(component.getByTestId('sharing-email-hint')).toHaveText(
    'Type their full email to share this page with them.',
  );
  await expect(component.getByTestId('share-list-request')).toHaveText('null');
});

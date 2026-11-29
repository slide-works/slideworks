import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS as IDS } from '../captions/testIds';
import {
  presentationControl,
  presentationState,
  presenterView,
} from '../test-support/fixtures/presenting';
import { me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

// The web phone speaker page when another phone holds control (SW-884 D41).
const view = presenterView();
const deckId = view.id;
const route = { hooksConfig: { route: `/remote/${deckId}` } };

async function open(page: Page) {
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({ timer: { state: 'paused', elapsedMs: 760000 } }),
    },
  });
  return hub;
}

const live = (page: Page) =>
  expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');

test('SpeakerPage_WhenAnotherPhoneHoldsControl_ShouldShowBannerAndDisableControls', async ({
  mount,
  page,
}) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId(IDS.controlBanner)).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();

  hub.pushPresentationControl({ ...presentationControl(), deckId });

  await expect(page.getByTestId(IDS.controlBanner)).toContainText('Sam Lee took control');
  await expect(page.getByTestId(IDS.controlBannerName)).toHaveText('Sam Lee');
  await expect(page.getByTestId(IDS.controlTakeControl)).toHaveText('Take control');
  await expect(page.getByTestId('speaker-next')).toBeDisabled();
  await expect(page.getByTestId('speaker-previous')).toBeDisabled();
});

test('SpeakerPage_WhenTakeControlTapped_ShouldCallTheHubAndEnableControls', async ({
  mount,
  page,
}) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);
  hub.pushPresentationControl({ ...presentationControl(), deckId });
  await page.getByTestId(IDS.controlTakeControl).click();

  await expect.poll(() => hub.takeControls).toEqual([deckId]);
  await expect(page.getByTestId(IDS.controlBanner)).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();
});

test('SpeakerPage_WhenCallRefusedNotInControl_ShouldShowNoError', async ({ mount, page }) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);

  hub.fail('UpdatePresentation', 'not_in_control');
  await page.getByTestId('speaker-next').click();

  await expect.poll(() => hub.updates).toHaveLength(1);
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

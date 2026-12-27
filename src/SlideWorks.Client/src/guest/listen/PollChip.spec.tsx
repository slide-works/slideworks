import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { stubOpenResponses } from '../../openResponses/stubOpenResponses';
import type { WordCloudEvent } from '../../openResponses/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import type { AudienceCurrent } from '../audienceEvents';
import { LISTEN_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 740, height: 360 } });

const CHIP = 'Question open · turn upright to answer';

test('PollChip_WhenAWordCloudIsOpenSideways_ShouldSayTurnUpright', async ({ mount, page }) => {
  const view = guestView('live');
  const question = 'One word for today?';
  const current = {
    ...view.state.current!,
    layout: 'word-cloud',
    slots: { question },
  } as AudienceCurrent;
  const guest = { ...view, state: { ...view.state, current } };
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  const round = { round: 'round_1', number: 1, revealed: true } as const;
  await stubOpenResponses(page, {
    slide: current.index,
    view: {
      phase: 'open',
      ...round,
      revision: 1,
      kind: 'word-cloud',
      question,
      guests: 0,
      mineWords: [],
    },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });

  const chip = page.getByTestId(IDS.pollChip);
  const said = page.getByRole('status').filter({ hasText: CHIP });
  await expect(chip).toHaveText(CHIP);
  await expect(chip).toBeVisible();
  await expect(said).toHaveCount(1);

  const closed: WordCloudEvent = {
    ...round,
    type: 'wordCloud',
    slide: current.index,
    phase: 'closed',
    revision: 2,
    guests: 0,
    words: [],
  };
  hub.pushWordCloud(closed);
  await expect(chip).toHaveCount(0);
  await expect(said).toHaveCount(0);
});

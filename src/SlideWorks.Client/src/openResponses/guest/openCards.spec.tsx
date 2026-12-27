import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { stubOpenResponses } from '../stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import type { GuestResponseView } from '../types';
import { OpenAnswerCard } from './OpenAnswerCard';
import { WordCard } from './WordCard';

// What the two cards tell onOpen (contract C8).

const round = { phase: 'open', round: 'round_1', number: 1, revision: 4, revealed: true } as const;
const words: GuestResponseView = {
  ...round,
  kind: 'word-cloud',
  question: 'One word for today?',
  guests: 0,
  mineWords: [],
};
const text: GuestResponseView = {
  ...round,
  kind: 'open-text',
  question: 'What should we do next?',
  guests: 0,
  mineText: '',
};

// The round closes while a send is on its way: the refusal makes the card read the view again.
async function closeOnSend(page: Page, view: GuestResponseView) {
  const stub = await stubOpenResponses(page, { slide: 3, view });
  stub.reply({ status: 409, json: { error: 'wrong_phase', message: 'Closed.' } });
  return async () => {
    await page.route(/\/api\/join\/482913\/slides\/3\/response$/, (route) =>
      route.fulfill({ json: { ...view, phase: 'closed', revision: 5 } }),
    );
    await page.getByTestId(IDS.input).first().fill('Calm');
    await page.getByTestId(IDS.submit).click();
  };
}

test('WordCard_WhenTheRoundOpensAndCloses_ShouldSaySo', async ({ mount, page }) => {
  const close = await closeOnSend(page, words);
  const said: boolean[] = [];
  await mount(
    <WordCard code="482913" slide={3} status="live" onOpen={(open) => void said.push(open)} />,
  );
  await expect.poll(() => said).toEqual([false, true]);

  await close();

  await expect.poll(() => said).toEqual([false, true, false]);
});

test('OpenAnswerCard_WhenTheRoundOpensAndCloses_ShouldSaySo', async ({ mount, page }) => {
  const close = await closeOnSend(page, text);
  const said: boolean[] = [];
  await mount(
    <OpenAnswerCard
      code="482913"
      slide={3}
      status="live"
      onOpen={(open) => void said.push(open)}
    />,
  );
  await expect.poll(() => said).toEqual([false, true]);

  await close();

  await expect.poll(() => said).toEqual([false, true, false]);
});

test('OpenCard_WhenItLeavesTheScreen_ShouldSayItIsNotOpen', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: words });
  await stubOpenResponses(page, { slide: 4, view: text });
  const cloud: boolean[] = [];
  const answer: boolean[] = [];
  const component = await mount(
    <div>
      <WordCard code="482913" slide={3} status="live" onOpen={(open) => void cloud.push(open)} />
      <OpenAnswerCard
        code="482913"
        slide={4}
        status="live"
        onOpen={(open) => void answer.push(open)}
      />
    </div>,
  );
  await expect.poll(() => [cloud.at(-1), answer.at(-1)]).toEqual([true, true]);

  await component.unmount();

  await expect.poll(() => [cloud.at(-1), answer.at(-1)]).toEqual([false, false]);
});

test('OpenCard_WhenTheCallerPassesANewCallback_ShouldNotTellItAgain', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: words });
  await stubOpenResponses(page, { slide: 4, view: text });
  const cloud: boolean[] = [];
  const answer: boolean[] = [];
  // A new pair of functions on each call, as a caller's inline arrows are on each render.
  const cards = () => (
    <div>
      <WordCard code="482913" slide={3} status="live" onOpen={(open) => void cloud.push(open)} />
      <OpenAnswerCard
        code="482913"
        slide={4}
        status="live"
        onOpen={(open) => void answer.push(open)}
      />
    </div>
  );
  const component = await mount(cards());
  await expect.poll(() => [cloud.at(-1), answer.at(-1)]).toEqual([true, true]);

  await component.update(cards());
  await component.update(cards());
  await component.unmount();

  await expect
    .poll(() => [cloud, answer])
    .toEqual([
      [false, true, false],
      [false, true, false],
    ]);
});

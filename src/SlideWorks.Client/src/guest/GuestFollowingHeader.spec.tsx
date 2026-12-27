import { test, expect } from '@playwright/experimental-ct-react';
import { guestView } from '../test-support/fixtures/guestStates';
import { expectNoSidewaysScroll, fontsLoaded, PHONE } from '../test-support/phone';
import { GuestFollowingHeader } from './GuestFollowingHeader';
import { LanguageChip } from './language/LanguageChip';
import { GUEST_TEST_IDS as IDS } from './testIds';

test.use(PHONE);

const view = guestView('live');
const LONG =
  'What we learned shipping smaller changes every single day for a whole quarter, and why';

// How many lines of its own height the title takes.
const lines = (title: Element) =>
  Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));

for (const [name, deckTitle] of [
  ['of words', LONG],
  ['of one word', 'T'.repeat(120)],
] as const) {
  test(`GuestHeader_WhenTheDeckTitleIsLong_ShouldUseTwoLines: ${name}`, async ({ mount, page }) => {
    await mount(<GuestFollowingHeader view={{ ...view, deckTitle }} reconnecting={false} />);
    await fontsLoaded(page);

    expect(await page.getByTestId(IDS.deckTitle).evaluate(lines)).toBe(2);
    await expectNoSidewaysScroll(page);
  });
}

test('GuestHeader_WhenTheLanguageChipIsTouched_ShouldTakeAFingerAndKeepTheHeaderAsTall', async ({
  mount,
  page,
}) => {
  const chip = <LanguageChip short="ไทย" label="Read the slides in Thai" onOpen={() => {}} />;
  // A title of one line, which leaves the header at its lowest.
  const header = await mount(
    <GuestFollowingHeader view={{ ...view, deckTitle: 'Plan' }} reconnecting={false} />,
  );
  await fontsLoaded(page);
  const without = (await header.boundingBox())!.height;

  await header.update(
    <GuestFollowingHeader
      view={{ ...view, deckTitle: 'Plan' }}
      reconnecting={false}
      languageChip={chip}
    />,
  );

  const button = (await page.getByTestId(IDS.languageChip).boundingBox())!;
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect((await header.boundingBox())!.height).toBe(without);
  const live = (await page.getByTestId(IDS.chip).boundingBox())!;
  expect(button.x + button.width).toBeLessThanOrEqual(live.x);
  const title = (await page.getByTestId(IDS.deckTitle).boundingBox())!;
  expect(title.x + title.width).toBeLessThanOrEqual(button.x);
});

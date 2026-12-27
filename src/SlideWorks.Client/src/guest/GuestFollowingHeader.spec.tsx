import { test, expect } from '@playwright/experimental-ct-react';
import { guestView } from '../test-support/fixtures/guestStates';
import { expectNoSidewaysScroll, fontsLoaded, PHONE } from '../test-support/phone';
import { GuestFollowingHeader } from './GuestFollowingHeader';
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

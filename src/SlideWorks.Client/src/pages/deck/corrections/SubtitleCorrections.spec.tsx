import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckCorrectionsView, PutDeckCorrectionsRequest } from '../../../api/types';
import {
  deckCorrectionsDuplicateHeard,
  deckCorrectionsView,
  putDeckCorrectionsRequest,
} from '../../../test-support/fixtures/deckCorrections';
import { SubtitleCorrections } from './SubtitleCorrections';
import { SUBTITLE_CORRECTIONS_TEST_IDS as IDS } from './subtitleCorrectionsTestIds';

// The deck page's corrections card against C3's sample: two pairs, three suggestions, a maximum of 100. Save sends the
// whole list; a refusal shows its own text and takes focus; a chip adds a row with its meant text.

const DECK = 'deck-sw1159';
const path = `**/api/decks/${DECK}/corrections`;

async function stub(
  page: Page,
  view: DeckCorrectionsView,
  put: { status: number; json: unknown } = { status: 200, json: {} },
) {
  const sent: PutDeckCorrectionsRequest[] = [];
  await page.route(path, (route) => {
    if (route.request().method() === 'PUT') {
      sent.push(route.request().postDataJSON() as PutDeckCorrectionsRequest);
      return route.fulfill(put);
    }
    return route.fulfill({ json: view });
  });
  return sent;
}

test('SubtitleCorrections_When_Loaded_Should_ShowTheSample', async ({ mount, page }) => {
  await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  await expect(page.getByTestId(IDS.title)).toHaveText('Subtitle corrections');
  await expect(page.getByTestId(IDS.heard(1))).toHaveValue('cube control');
  await expect(page.getByTestId(IDS.meant(1))).toHaveValue('kubectl');
  await expect(page.getByTestId(IDS.heard(2))).toHaveValue('post gress');
  await expect(page.getByTestId(IDS.meant(2))).toHaveValue('Postgres');
  await expect(page.getByTestId(IDS.suggestion)).toHaveText([
    'useState',
    'docker-compose.yml',
    'api/v2',
  ]);
  await expect(
    page.getByRole('button', { name: 'Remove correction cube control => kubectl' }),
  ).toBeVisible();
  await expect(page.getByTestId(IDS.saved)).toHaveCount(0);
});

test('SubtitleCorrections_When_AddedEditedAndRemoved_Should_SaveTheWholeList', async ({
  mount,
  page,
}) => {
  const sent = await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  await page.getByTestId(IDS.remove(2)).click();
  await page.getByTestId(IDS.add).click();
  await expect(page.getByTestId(IDS.heard(2))).toBeFocused();
  await page.getByTestId(IDS.heard(2)).fill('engine x');
  await page.getByTestId(IDS.meant(2)).fill('nginx');
  await page.getByTestId(IDS.meant(1)).fill('kubectl!');
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saved)).toHaveText('Saved');
  expect(sent).toEqual([
    putDeckCorrectionsRequest({
      corrections: [
        { heard: 'cube control', meant: 'kubectl!' },
        { heard: 'engine x', meant: 'nginx' },
      ],
    }),
  ]);
});

test('SubtitleCorrections_When_ASuggestionIsTapped_Should_AddARowAndFocusItsHeard', async ({
  mount,
  page,
}) => {
  await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  await page.getByTestId(IDS.suggestion).nth(1).click();

  await expect(page.getByTestId(IDS.heard(3))).toHaveValue('');
  await expect(page.getByTestId(IDS.meant(3))).toHaveValue('docker-compose.yml');
  await expect(page.getByTestId(IDS.heard(3))).toBeFocused();
});

test('SubtitleCorrections_When_AtTheMaximum_Should_DisableAdd', async ({ mount, page }) => {
  await stub(page, deckCorrectionsView({ max: 2 }));
  await mount(<SubtitleCorrections deckId={DECK} />);

  await expect(page.getByTestId(IDS.add)).toBeDisabled();
  await expect(page.getByTestId(IDS.suggestion).first()).toBeDisabled();
  await page.getByTestId(IDS.remove(1)).click();
  await expect(page.getByTestId(IDS.add)).toBeEnabled();
});

const REFUSALS: ReadonlyArray<[string, string]> = [
  ['too_many_corrections', 'A deck can have up to 100 corrections.'],
  ['correction_empty', 'Fill in both what was heard and what was meant.'],
  ['correction_too_long', 'Keep each side to 80 characters.'],
  ['something_else', "The corrections weren't saved. Try again."],
  ['corrections_missing', "The corrections weren't saved. Try again."],
];

for (const [error, text] of REFUSALS) {
  test(`SubtitleCorrections_When_SaveRefusedWith_${error}_Should_ShowItsTextAndFocusIt`, async ({
    mount,
    page,
  }) => {
    await stub(page, deckCorrectionsView(), { status: 400, json: { error, message: 'x' } });
    await mount(<SubtitleCorrections deckId={DECK} />);

    await page.getByTestId(IDS.save).click();

    await expect(page.getByTestId(IDS.message)).toHaveText(text);
    await expect(page.getByTestId(IDS.message)).toBeFocused();
    await expect(page.getByTestId(IDS.saved)).toHaveCount(0);
    await expect(page.getByTestId(IDS.heard(1))).toHaveValue('cube control');
  });
}

test('SubtitleCorrections_When_SaveRefusedAsDuplicateHeard_Should_NameTheRepeatedHeard', async ({
  mount,
  page,
}) => {
  const view = deckCorrectionsView();
  await stub(page, view, { status: 400, json: deckCorrectionsDuplicateHeard() });
  await mount(<SubtitleCorrections deckId={DECK} />);

  await page.getByTestId(IDS.heard(2)).fill('cube control');
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.message)).toHaveText('“cube control” is already in the list.');
  await expect(page.getByTestId(IDS.message)).toBeFocused();
});

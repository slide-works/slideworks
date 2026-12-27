import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckCorrectionsView, PutDeckCorrectionsRequest } from '../../../api/types';
import {
  deckCorrectionsDuplicateHeard,
  deckCorrectionsView,
  putDeckCorrectionsRequest,
} from '../../../test-support/fixtures/deckCorrections';
import { PHONE, expectNoSidewaysScroll, expectTouchSize } from '../../../test-support/phone';
import { SubtitleCorrections } from './SubtitleCorrections';
import { SUBTITLE_CORRECTIONS_TEST_IDS as IDS } from './subtitleCorrectionsTestIds';

// The deck page's corrections card against C3's sample: two pairs, three suggestions, a maximum of 100. Save sends the
// whole list; a refusal shows its own text and takes focus; a chip adds a row with its meant text.

const DECK = 'deck-sw1159';
const path = `**/api/decks/${DECK}/corrections`;

async function stub(
  page: Page,
  view: DeckCorrectionsView,
  put?: { status: number; json: unknown },
) {
  const sent: PutDeckCorrectionsRequest[] = [];
  await page.route(path, (route) => {
    if (route.request().method() === 'PUT') {
      sent.push(route.request().postDataJSON() as PutDeckCorrectionsRequest);
      const body = sent.at(-1)!;
      // A saved list comes back trimmed, with the suggestions it no longer needs.
      const saved: DeckCorrectionsView = {
        ...view,
        corrections: body.corrections.map((c) => ({
          heard: c.heard.trim(),
          meant: c.meant.trim(),
        })),
        suggestions: view.suggestions.filter(
          (t) => !body.corrections.some((c) => c.meant.trim() === t),
        ),
      };
      return route.fulfill(put ?? { json: saved });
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

test('SubtitleCorrections_When_Saved_Should_ShowTheReturnedViewAndDropUsedChips', async ({
  mount,
  page,
}) => {
  await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  await page.getByTestId(IDS.suggestion).first().click();
  await page.getByTestId(IDS.heard(3)).fill('  use state  ');
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saved)).toHaveText('Saved');
  await expect(page.getByTestId(IDS.heard(3))).toHaveValue('use state');
  await expect(page.getByTestId(IDS.suggestion)).toHaveText(['docker-compose.yml', 'api/v2']);
});

test('SubtitleCorrections_When_AnotherRowIsRemoved_Should_NotMoveFocus', async ({
  mount,
  page,
}) => {
  await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  await page.getByTestId(IDS.add).click();
  await page.getByTestId(IDS.remove(1)).click();

  await expect(page.getByTestId(IDS.heard(2))).not.toBeFocused();
});

test('SubtitleCorrections_When_AtTheMaximum_Should_DisableAdd', async ({ mount, page }) => {
  await stub(page, deckCorrectionsView({ max: 2 }));
  await mount(<SubtitleCorrections deckId={DECK} />);

  await expect(page.getByTestId(IDS.add)).toBeDisabled();
  await expect(page.getByTestId(IDS.suggestion).first()).toBeDisabled();
  await page.getByTestId(IDS.remove(1)).click();
  await expect(page.getByTestId(IDS.add)).toBeEnabled();
});

test('SubtitleCorrections_AtEverySize_ShouldLabelBothBoxes', async ({ mount, page }) => {
  await stub(page, deckCorrectionsView());
  await mount(<SubtitleCorrections deckId={DECK} />);

  for (const width of [1280, 360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    for (const [label, input, name] of [
      ['Heard', page.getByTestId(IDS.heard(2)), 'Heard, correction 2'],
      ['Meant', page.getByTestId(IDS.meant(2)), 'Meant, correction 2'],
    ] as const) {
      await expect(input).toHaveAccessibleName(name);
      const text = page.getByTestId(IDS.row(2)).getByText(label, { exact: true });
      await expect(text).toBeVisible();
      const over = (await text.boundingBox())!;
      const box = (await input.boundingBox())!;
      expect(over.y + over.height, `${label} at ${width}px`).toBeLessThanOrEqual(box.y);
      expect(Math.abs(over.x - box.x), `${label} at ${width}px`).toBeLessThanOrEqual(1);
    }
    await expectNoSidewaysScroll(page);
  }
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('SubtitleCorrections_OnATouchScreen_ShouldGiveAddAndRemoveATouchTarget', async ({
    mount,
    page,
  }) => {
    await stub(page, deckCorrectionsView());
    await mount(<SubtitleCorrections deckId={DECK} />);

    await expectTouchSize(page.getByTestId(IDS.add));
    await expectTouchSize(page.getByTestId(IDS.remove(1)));
  });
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

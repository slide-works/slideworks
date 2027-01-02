import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { talk } from '../../../test-support/fixtures/talkResults';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { AnswerKind, Other, RoundAnswers, TalkRound } from '../types';
import { Choices } from './Choices';
import { Points } from './Points';
import { Ranking } from './Ranking';
import { Scales } from './Scales';

type Of<K extends AnswerKind> = Extract<RoundAnswers, { kind: K }>;

// The sample talk's first round of a kind, with its answers.
function sample<K extends AnswerKind>(kind: K): { round: TalkRound; answers: Of<K> } {
  const round = talk.questions.flatMap((q) => q.rounds).find((r) => r.answers.kind === kind)!;
  return { round, answers: round.answers as Of<K> };
}

const choices = sample('choices');
const scales = sample('scales');
const ranking = sample('ranking');
const points = sample('points');
const shared = { deckId: 'd1', readAt: 1 };
const label = '10 Dec';

const otherChoices: Other<'choices'> = {
  answers: {
    kind: 'choices',
    options: choices.answers.options.map((option, i) => ({ ...option, count: 3 + 2 * i })),
  },
  answered: 24,
  label,
};

// The same rows in the other order, each with another number.
const otherRanking: Other<'ranking'> = {
  answers: {
    ...ranking.answers,
    rows: [...ranking.answers.rows].reverse().map((row, i) => ({ ...row, average: 1.4 + 0.5 * i })),
  },
  answered: 21,
  label,
};

const nobody = { ...choices.round, answered: 0 };
const unanswered: Of<'choices'> = {
  kind: 'choices',
  options: choices.answers.options.map((option) => ({ ...option, count: 0 })),
};

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('BarKinds_WhenComparing_ShouldShowBothNumbersAsText', async ({ mount, page }) => {
  await mount(<Choices {...shared} {...choices} other={otherChoices} />);

  await expect(page.getByTestId(IDS.barValue).first()).toHaveText('37% · 14');
  await expect(page.getByTestId(IDS.barOther).first()).toHaveText('10 Dec: 13%');
  await expect(page.getByTestId(IDS.barFill)).toHaveCount(4);
  await expect(page.getByTestId(IDS.barOtherFill)).toHaveCount(4);
});

test('BarKinds_WhenOneTalkHadNoAnswers_ShouldStillShowTheOther: this one had none', async ({
  mount,
  page,
}) => {
  await mount(<Choices {...shared} round={nobody} answers={unanswered} other={otherChoices} />);

  await expect(page.getByTestId(IDS.barFill)).toHaveCount(0);
  await expect(page.getByTestId(IDS.barOtherFill)).toHaveCount(4);
  await expect(page.getByTestId(IDS.barValue).first()).toHaveText('No answers');
  await expect(page.getByTestId(IDS.barOther).first()).toHaveText('10 Dec: 13%');
});

test('BarKinds_WhenOneTalkHadNoAnswers_ShouldStillShowTheOther: the other had none', async ({
  mount,
  page,
}) => {
  await mount(
    <Choices {...shared} {...choices} other={{ answers: unanswered, answered: 0, label }} />,
  );

  await expect(page.getByTestId(IDS.barFill)).toHaveCount(4);
  await expect(page.getByTestId(IDS.barOtherFill)).toHaveCount(0);
  await expect(page.getByTestId(IDS.barValue).first()).toHaveText('37% · 14');
  await expect(page.getByTestId(IDS.barOther).first()).toHaveText('10 Dec: no answers');
});

const noneRanked: Of<'ranking'> = {
  ...ranking.answers,
  find: 'winner',
  rows: ranking.answers.rows.map((row) => ({ ...row, average: null })),
};
const noneScaled: Of<'scales'> = {
  ...scales.answers,
  rows: scales.answers.rows.map((row) => ({ ...row, average: null })),
};
const nonePointed: Of<'points'> = {
  ...points.answers,
  rows: points.answers.rows.map((row) => ({ ...row, average: null, total: 0 })),
};
const winner: Of<'ranking'> = { ...ranking.answers, find: 'winner' };

// One talk with answers and one without, for the three other kinds, both ways round.
const oneEmpty = [
  {
    name: 'scales: this one had none',
    rows: noneScaled.rows.length,
    card: (
      <Scales
        {...shared}
        round={nobody}
        answers={noneScaled}
        other={{ ...scales, answered: 9, label }}
      />
    ),
    filled: 'other',
  },
  {
    name: 'scales: the other had none',
    rows: noneScaled.rows.length,
    card: <Scales {...shared} {...scales} other={{ answers: noneScaled, answered: 0, label }} />,
    filled: 'this',
  },
  {
    name: 'ranking: this one had none',
    rows: noneRanked.rows.length,
    card: (
      <Ranking
        {...shared}
        round={nobody}
        answers={noneRanked}
        other={{ answers: winner, answered: 9, label }}
      />
    ),
    filled: 'other',
  },
  {
    name: 'ranking: the other had none',
    rows: noneRanked.rows.length,
    card: (
      <Ranking
        {...shared}
        {...ranking}
        answers={winner}
        other={{ answers: noneRanked, answered: 0, label }}
      />
    ),
    filled: 'this',
  },
  {
    name: 'points: this one had none',
    rows: nonePointed.rows.length,
    card: (
      <Points
        {...shared}
        round={nobody}
        answers={nonePointed}
        other={{ ...points, answered: 9, label }}
      />
    ),
    filled: 'other',
  },
  {
    name: 'points: the other had none',
    rows: nonePointed.rows.length,
    card: <Points {...shared} {...points} other={{ answers: nonePointed, answered: 0, label }} />,
    filled: 'this',
  },
] as const;

for (const { name, rows, card, filled } of oneEmpty) {
  test(`BarKinds_WhenOneTalkHadNoAnswers_ShouldStillShowTheOther: ${name}`, async ({
    mount,
    page,
  }) => {
    await mount(card);

    await expect(page.getByTestId(IDS.barFill)).toHaveCount(filled === 'this' ? rows : 0);
    await expect(page.getByTestId(IDS.barOtherFill)).toHaveCount(filled === 'other' ? rows : 0);
    const empty = filled === 'this' ? IDS.barOther : IDS.barValue;
    await expect(page.getByTestId(empty).first()).toContainText(/no answers/i);
  });
}

test('gives a ranking nobody answered no places and no run-off line', async ({ mount, page }) => {
  const component = await mount(
    <Ranking
      {...shared}
      round={nobody}
      answers={noneRanked}
      other={{ answers: winner, answered: 9, label }}
    />,
  );

  await expect(page.getByTestId(IDS.barLabel)).toHaveText(noneRanked.rows.map((row) => row.text));
  await expect(component).not.toContainText('run-off');
});

test('puts an Arabic item’s place on the left, as every other row’s', async ({ mount, page }) => {
  await mount(
    <Ranking
      {...shared}
      {...ranking}
      answers={{ ...ranking.answers, rows: [{ text: 'اطلب المراجعة', average: 1 }] }}
    />,
  );

  const label = page.getByTestId(IDS.barLabel);
  await expect(label).toHaveText('1. اطلب المراجعة');
  await expect(label).toHaveCSS('direction', 'ltr');
});

test('says the order is the run-off’s only for a ranking that looked for a winner', async ({
  mount,
}) => {
  const component = await mount(<Ranking {...shared} {...ranking} />);
  await expect(component).not.toContainText('run-off');

  await component.update(
    <Ranking {...shared} {...ranking} answers={{ ...ranking.answers, find: 'winner' }} />,
  );

  await expect(component).toContainText('In the order of the run-off.');
});

test('draws each kind in its own box', async ({ mount, page }) => {
  await mount(
    <div>
      <Choices {...shared} {...choices} />
      <Scales {...shared} {...scales} />
      <Ranking {...shared} {...ranking} />
      <Points {...shared} {...points} />
    </div>,
  );

  await expect(page.getByTestId(IDS.scales).getByTestId(IDS.barValue).first()).toContainText(
    ' of 5',
  );
  await expect(page.getByTestId(IDS.ranking).getByTestId(IDS.barLabel).first()).toHaveText(
    '1. Review wait',
  );
  await expect(page.getByTestId(IDS.points).getByTestId(IDS.barValue).first()).toHaveText('45 avg');
});

test('keeps long, Thai and Arabic options within 320 px at 200% text', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: ':root { font-size: 32px }' });
  const texts = ['x'.repeat(200), 'เขียน pull request ให้เล็กลง', 'اطلب المراجعة في وقت أبكر'];
  const answers: Of<'choices'> = {
    kind: 'choices',
    options: texts.map((text) => ({ text, count: 5 })),
  };

  await mount(
    <div className="p-4">
      <Choices
        {...shared}
        round={choices.round}
        answers={answers}
        other={{ answers, answered: 24, label: '2026-12-10 10:30 UTC+07' }}
      />
    </div>,
  );

  await expect(page.getByTestId(IDS.barLabel)).toHaveText(texts);
  expect(await overflow(page)).toBe(0);
});

for (const width of [720, 360]) {
  for (const compared of [false, true]) {
    const name = `${compared ? 'compared-' : ''}${width}`;
    test(`screenshot: BarKinds ${name}`, async ({ mount, page }) => {
      await page.setViewportSize({ width, height: 900 });

      const cards = await mount(
        <div className="flex flex-col gap-4 bg-panel p-4">
          <Choices {...shared} {...choices} other={compared ? otherChoices : undefined} />
          <Scales
            {...shared}
            {...scales}
            other={
              compared
                ? {
                    answers: {
                      ...scales.answers,
                      rows: scales.answers.rows.map((row) => ({ ...row, average: 3.3 })),
                    },
                    answered: 24,
                    label,
                  }
                : undefined
            }
          />
          <Ranking
            {...shared}
            {...ranking}
            answers={{ ...ranking.answers, find: 'winner' }}
            other={
              compared
                ? { ...otherRanking, answers: { ...otherRanking.answers, find: 'winner' } }
                : undefined
            }
          />
          <Points
            {...shared}
            {...points}
            other={compared ? { answers: points.answers, answered: 29, label } : undefined}
          />
        </div>,
      );

      await expect(cards).toHaveScreenshot(`bar-kinds-${name}.png`);
    });
  }
}

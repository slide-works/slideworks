import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PollControlView } from '../../../polls/types';
import { JoinProvider } from '../../../slides/JoinContext';
import { PollScreenFixture } from '../../../slides/PollScreenFixture';
import { SlideRenderer } from '../../../slides/SlideRenderer';
import type { Slots } from '../../../slides/slots';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../test-support/fixtures/questionStates';
import { deckPlay } from '../../../test-support/fixtures/screens';
import type { ScalesResults } from '../../types';
import {
  QUESTION_SLIDE_TEST_IDS as IDS,
  questionRowTestId,
  questionTrackTestId,
  questionValueTestId,
} from '../testIds';
import { ScalesBody } from './ScalesBody';
import { SCALES_SLIDE_TEST_IDS as SCALES } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const live = { ...deckPlay.join, live: true };

type Shown = {
  statements?: string[];
  rows?: ScalesResults['rows'] | null;
  min?: number;
  max?: number;
  labels?: [string | null, string | null];
  question?: string;
  palette?: string;
  view?: Partial<PollControlView>;
};

const sample = questionControlView('scales');
const sampleRows = (sample.results as ScalesResults).rows;

// The whole slide with the presenter's view behind it; `rows: null` is a slide with no live data.
function scalesSlide({
  statements = sample.options,
  rows = sampleRows.slice(0, statements.length),
  min = 1,
  max = 5,
  labels = ['Not at all', 'Completely'],
  question = 'How true is this of our team today?',
  palette = 'cobalt',
  view = {},
}: Shown = {}) {
  const [minLabel, maxLabel] = labels;
  const slots: Slots['scales'] = {
    question,
    statements,
    min,
    max,
    ...(minLabel ? { minLabel } : {}),
    ...(maxLabel ? { maxLabel } : {}),
  };
  const control =
    rows === null
      ? null
      : questionControlView('scales', {
          options: statements,
          ask: { type: 'scales', min, max, minLabel, maxLabel },
          results: { type: 'scales', rows },
          ...view,
        });
  return (
    <JoinProvider deckId={deckPlay.id} join={live} owner={false}>
      <PollScreenFixture control={control}>
        <SlideRenderer
          slide={{ number: sample.slide, layout: 'scales', part: null, deepDive: false, slots }}
          deck={{
            title: 'Ship smaller',
            author: 'Sam Rivera',
            parts: [],
            deepDives: [],
            look: lookViewOf('talk', palette),
          }}
          total={6}
          step={0}
        />
      </PollScreenFixture>
    </JoinProvider>
  );
}

const row = (page: Page, position: number) => page.getByTestId(questionRowTestId(position));
const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;

// The average's centre, as a share of its track's width.
async function dotAt(page: Page, position: number) {
  const track = await box(page, questionTrackTestId(position));
  const dot = (await row(page, position).getByTestId(SCALES.average).boundingBox())!;
  return { share: (dot.x + dot.width / 2 - track.x) / track.width, dot, track };
}

// How many peaks the drawn curve has, read off the drawing from left to right.
function humps(page: Page, position: number) {
  return row(page, position)
    .getByTestId(SCALES.curve)
    .evaluate((path) => {
      const shape = path as SVGPathElement;
      const length = shape.getTotalLength();
      const heights: number[] = [];
      let farthest = 0;
      for (let at = 0; at <= length; at += length / 2000) {
        const point = shape.getPointAtLength(at);
        // The closing line runs back along the axis: stop where the curve does.
        if (point.x < farthest) break;
        farthest = point.x;
        heights.push(100 - point.y);
      }
      let peaks = 0;
      let rising = false;
      for (let i = 1; i < heights.length; i++) {
        if (heights[i] > heights[i - 1] + 0.01) rising = true;
        else if (heights[i] < heights[i - 1] - 0.01) {
          if (rising) peaks++;
          rising = false;
        }
      }
      return peaks;
    });
}

test('the body mounts', async ({ mount, page }) => {
  await mount(<ScalesBody slots={LAYOUT_SLOTS.scales} screen={null} hidden={false} />);
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
});

test('puts the dot at the average of the steps', async ({ mount, page }) => {
  // The steps stand between 4% and 96% of the track.
  const expected = (average: number, min: number, max: number) =>
    0.04 + ((average - min) / (max - min)) * 0.92;
  const counts = [1, 1, 1, 1, 1];
  const component = await mount(
    scalesSlide({ rows: [1, 3, 3.8, 5].map((average) => ({ average, counts })) }),
  );
  for (const [position, average] of [1, 3, 3.8, 5].entries()) {
    const { share, dot, track } = await dotAt(page, position);
    expect(share).toBeCloseTo(expected(average, 1, 5), 2);
    expect(dot.width).toBeCloseTo(dot.height, 1);
    expect(dot.y).toBeGreaterThanOrEqual(track.y);
    expect(dot.y + dot.height).toBeLessThanOrEqual(track.y + track.height);
    await expect(row(page, position)).toContainText(average.toFixed(1));
  }

  // A scale from 0.
  const zero = { average: 2.5, counts: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] };
  await component.update(scalesSlide({ min: 0, max: 9, rows: [zero, zero, zero, zero] }));
  await expect.poll(async () => (await dotAt(page, 0)).share).toBeCloseTo(expected(2.5, 0, 9), 2);
});

test('draws two humps for a split room and one for agreement', async ({ mount, page }) => {
  await mount(
    scalesSlide({
      rows: [
        { average: 3, counts: [18, 2, 0, 2, 18] },
        { average: 3, counts: [1, 6, 26, 6, 1] },
        { average: 4, counts: [0, 0, 0, 40, 0] },
        { average: 1, counts: [1, 0, 0, 0, 0] },
      ],
    }),
  );
  await expect(page.getByTestId(SCALES.curve)).toHaveCount(4);
  expect(await Promise.all([0, 1, 2, 3].map((position) => humps(page, position)))).toEqual([
    2, 1, 1, 1,
  ]);
});

test('shows empty tracks until somebody answers', async ({ mount, page }) => {
  const nobody = sampleRows.map(() => ({ average: null, counts: [0, 0, 0, 0, 0] }));
  const component = await mount(scalesSlide());
  await expect(page.getByTestId(SCALES.curve)).toHaveCount(4);

  const empty = [
    { rows: null },
    { rows: nobody, view: { answered: 0 } },
    { view: { phase: 'draft' as const, answered: 0 } },
    { view: { roomSeesCounts: false } },
  ];
  for (const shown of empty) {
    await component.update(scalesSlide(shown));
    await expect(page.getByTestId(IDS.rows).locator('li')).toHaveText(sample.options);
    await expect(page.getByTestId(SCALES.drawing)).toHaveCount(0);
    await expect(page.getByTestId(SCALES.ends)).toHaveText('1 · Not at allCompletely · 5');
    await component.update(scalesSlide());
    await expect(page.getByTestId(SCALES.curve)).toHaveCount(4);
  }
});

test('draws no dot and no number for a statement nobody rated', async ({ mount, page }) => {
  const rows = [sampleRows[0], { average: null, counts: [0, 0, 0, 0, 0] }];
  await mount(scalesSlide({ statements: sample.options.slice(0, 2), rows }));
  await expect(page.getByTestId(SCALES.curve)).toHaveCount(2);
  await expect(page.getByTestId(SCALES.average)).toHaveCount(1);
  await expect(row(page, 1).getByTestId(SCALES.average)).toHaveCount(0);
});

test('tells a screen reader the average and the counts, and hides the drawing', async ({
  mount,
  page,
}) => {
  await mount(scalesSlide({ statements: sample.options.slice(0, 1) }));
  await expect(row(page, 0)).toContainText(
    'Average 3.8, 1: 1 answer, 2: 3 answers, 3: 8 answers, 4: 16 answers, 5: 10 answers',
  );
  // The drawn number is not said a second time.
  await expect(page.getByTestId(questionValueTestId(0))).toHaveText('3.8');
  await expect(page.getByTestId(questionValueTestId(0))).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByTestId(questionTrackTestId(0))).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByTestId(questionTrackTestId(0)).getByTestId(SCALES.drawing)).toHaveCount(1);
});

test('names the ends on the edges of the tracks, or gives only their numbers', async ({
  mount,
  page,
}) => {
  const component = await mount(scalesSlide());
  const ends = await box(page, SCALES.ends);
  const track = await box(page, questionTrackTestId(0));
  expect(ends.x).toBeCloseTo(track.x, 0);
  expect(ends.width).toBeCloseTo(track.width, 0);
  const axis = (await row(page, 0)
    .locator('line')
    .evaluate((el) => {
      const { x, width } = el.getBoundingClientRect();
      return { x, width };
    }))!;
  expect(axis.x).toBeCloseTo(track.x, 0);
  expect(axis.width).toBeCloseTo(track.width, 0);

  await component.update(scalesSlide({ labels: [null, null], min: 0 }));
  await expect(page.getByTestId(SCALES.ends)).toHaveText('05');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`keeps its drawing while the numbers change, with motion ${motion}`, async ({
    mount,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const component = await mount(scalesSlide());
    const curve = row(page, 0).getByTestId(SCALES.curve);
    const dot = row(page, 0).getByTestId(SCALES.average);
    await curve.evaluate((el) => (el.dataset.mine = 'curve'));
    const step = await page.getByTestId(IDS.block).getAttribute('data-step');

    const counts = [20, 3, 2, 3, 4];
    await component.update(scalesSlide({ rows: sampleRows.map(() => ({ average: 2, counts })) }));
    await expect(row(page, 0)).toContainText('2.0');
    await expect(curve).toHaveAttribute('data-mine', 'curve');
    await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', step!);
    const moving = motion === 'reduce' ? '0s' : '0.5s';
    await expect(curve).toHaveCSS('transition-duration', moving);
    await expect(dot).toHaveCSS('transition-duration', moving);
  });
}

// Eight different texts of exactly `length` characters.
const texts = (base: string, length: number) =>
  Array.from({ length: 8 }, (_, i) => `${i + 1} ${base.repeat(4)}`.slice(0, length));

const HARD = {
  capitals: {
    statements: texts(
      'we hear from the people who use what we build before we choose what comes next ',
      80,
    ).map((text) => text.toUpperCase()),
    labels: ['STRONGLY DISAGREE WITH A', 'WHOLEHEARTEDLY AGREE NOW'],
  },
  japanese: {
    statements: texts(
      '私たちは次に何を作るかを決める前に利用者の声をよく聞いてその理由をチーム全体で共有しています',
      80,
    ),
    labels: [
      'まったくそう思わないし、同意することもできない。',
      'とても強くそう思うし、心から同意することができる',
    ],
  },
} as const;

const TWO_LINES =
  'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??';

// Eight rows of ten counts, each with its own average on a scale from 1.
const tenSteps = Array.from({ length: 8 }, (_, i) => {
  const counts = Array.from({ length: 10 }, (__, step) => ((step + i) % 4) * 3);
  const sum = counts.reduce((total, count, step) => total + count * (step + 1), 0);
  const answers = counts.reduce((total, count) => total + count, 0);
  return { average: Math.round((sum / answers) * 10) / 10, counts };
});

for (const [script, { statements, labels }] of Object.entries(HARD)) {
  test(`keeps eight statements in ${script} between the question and the footer`, async ({
    mount,
    page,
  }) => {
    expect(labels.map((label) => label.length)).toEqual([24, 24]);
    await mount(
      scalesSlide({
        statements: [...statements],
        labels: [labels[0], labels[1]],
        question: TWO_LINES,
        rows: tenSteps,
        max: 10,
      }),
    );
    await expect(page.getByTestId(SCALES.curve)).toHaveCount(8);
    await expect(async () => {
      const question = await box(page, IDS.question);
      const block = await box(page, IDS.block);
      const state = await box(page, IDS.state);
      expect(block.y).toBeGreaterThanOrEqual(question.y + question.height);
      expect(block.y + block.height).toBeLessThanOrEqual(state.y);
    }).toPass({ timeout: 5000 });
  });
}

const THAI = [
  'เรารู้ว่าใครคือผู้ใช้ของเราและพวกเขาต้องการอะไร',
  'เราพูดคุยกันอย่างเปิดเผยเมื่อมีสิ่งที่ผิดพลาด',
  'เราส่งมอบงานได้โดยไม่ต้องรอการอนุมัติ',
  'ทุกคนรู้เป้าหมายของไตรมาสนี้',
];

const SCREENSHOTS = [
  { name: 'four-statements', shown: {} },
  {
    name: 'eight-statements',
    shown: {
      statements: [
        'People outside the team know what we are working on',
        'I can say no to work that doesn’t fit our goal',
        'We finish what we start before we pick up more',
        'New people ship something in their first week',
        'We hear from the people who use what we build',
        'Incidents end with a change, not with a name',
        'I know what the other half of the team is doing',
        'I would recommend this team to a friend',
      ],
      rows: [...sampleRows, ...sampleRows],
    },
  },
  { name: 'midnight', shown: { palette: 'midnight' } },
  {
    name: 'thai',
    shown: { statements: THAI, labels: ['ไม่เลย', 'อย่างยิ่ง'] as [string, string] },
  },
];

for (const { name, shown } of SCREENSHOTS) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    const component = await mount(scalesSlide(shown));
    await expect(page.getByTestId(SCALES.curve)).toHaveCount(shown.statements?.length ?? 4);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(component).toHaveScreenshot(`scales-${name}.png`);
  });
}

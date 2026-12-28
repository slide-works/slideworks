import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import worst from '@contracts/fit-worst-cases.json' with { type: 'json' };
import { JoinProvider } from '../../slides/JoinContext';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import { runningWith, slideTimer } from '../../test-support/fixtures/countdown';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { deckPlay, sampleDeck } from '../../test-support/fixtures/screens';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { CountdownSourceProvider } from '../CountdownSource';
import { SLIDE_COUNTDOWN_TEST_IDS as IDS } from './testIds';

// Every layout that can hold a timer (SW-614 C1), drawn with the worst legal body its fit fixtures have and the
// longest headline and kicker the server takes beside a timer. Nothing may be under the ring or its line, and the body
// ends no lower than under an ordinary two-line headline, which is what the server's body checks assume.

test.use({ viewport: { width: 1920, height: 1080 } });

// SlideTimerRules.LAYOUTS less the timer layout, which draws its own clock.
const LAYOUTS = [
  'bullets',
  'two-column',
  'practice',
  'compare',
  'big-number',
  'image',
  'video',
  'table',
  'chart',
  'gantt',
  'numbered-cards',
  'rules',
  'cards',
  'links',
  'stack',
  'bars',
  'flow',
  'levels',
  'columns-list',
  'timeline',
  'loop',
  'code',
];

type Slots = Record<string, unknown>;
type WorstCase = {
  fixture: string;
  layout: string;
  region: string;
  legal: boolean;
  surface?: 'dark';
  slots: Slots;
};
const CASES = worst.cases as unknown as WorstCase[];

// HeadingRules beside a timer: two lines in 1240 px at 48 px, 46 average characters each, and one kicker row. Each of
// these fills them: lowercase prose, capitals, the widest letter with no space to break at, and Thai.
const HEADLINES = {
  prose:
    'these checks catch stale builds before release our agents read the rules before they ship it,',
  capitals: 'CHECKS CATCH STALE BUILDS BEFORE THE RELEASE AND KEEP IT SAFE',
  wide: 'W'.repeat(48),
  thai: 'ทีมตรวจสอบกฎก่อนที่เอเจนต์จะทำงานทุกครั้งเพื่อไม่ให้งานที่ผิดหลุดไปถึงผู้ใช้จริงในวันปล่อย',
};
const KICKER = 'Platform engineering guild, quarterly guardrails session';
// Two lines at 64 px with the whole width: an ordinary slide's tallest heading.
const TWO_LINES = 'Write the check before the agent runs it, and keep that check next to the code';

const WIDE_LABEL = 'WORKSHOP MORNING LAB ONE';

// The body's gap under the heading is chrome.css's `.sw-body`. A layout module's own `margin: 0` has the same
// specificity, and the built app puts chrome.css after the layouts, so the gap holds there. The CT bundle's order is
// not fixed, so the built app's order is restored here, once a mount has loaded the CSS.
const asBuilt = (page: Page) =>
  page.addStyleTag({ content: '.sw-body { margin-top: var(--sw-space-5); }' });

type Drawn = {
  c: WorstCase;
  headline: string;
  timed: boolean;
  deepDive?: boolean;
  joinBar?: boolean;
};

// A plain function: CT only mounts components from source. The countdown runs in its last minute with the longest
// label, so the line under the ring is as wide as it gets.
function slide({ c, headline, timed, deepDive = false, joinBar = false }: Drawn) {
  const countdown = runningWith(47_000, { label: WIDE_LABEL });
  return (
    <CountdownSourceProvider
      source={{
        countdown: {
          ...countdown,
          clock: { ...countdown.clock!, receivedAt: Number.MAX_SAFE_INTEGER },
        },
        settled: true,
      }}
    >
      <SlideRenderer
        slide={
          {
            number: 3,
            layout: c.layout,
            part: null,
            deepDive,
            surface: c.surface ?? null,
            timer: timed ? slideTimer() : undefined,
            slots: { ...c.slots, kicker: KICKER, headline },
          } as unknown as RenderableSlide
        }
        deck={{
          title: sampleDeck.title,
          author: sampleDeck.author,
          parts: sampleDeck.parts,
          deepDives: [],
          look: { ...lookViewOf('talk', 'cobalt'), joinBar },
          interactive: false,
        }}
        total={sampleDeck.slides.length}
        step={99}
      />
    </CountdownSourceProvider>
  );
}

// What the slide draws, in canvas px: the ring and its line, everything else that the layout draws and that reaches
// into either, and where the body ends.
function measure(page: Page, layout: string) {
  return page.getByTestId(`layout-${layout}`).evaluate(
    (root, ids) => {
      const slide = root.closest('[data-layout]')!.getBoundingClientRect();
      const ring = root.querySelector(`[data-testid="${ids.ring}"]`);
      const parts = ring
        ? [
            ring.getBoundingClientRect(),
            ring.querySelector(`[data-testid="${ids.line}"]`)!.getBoundingClientRect(),
          ]
        : [];
      const hits: string[] = [];
      let lowest = 0;
      const check = (rect: DOMRect, what: string, inBody: boolean) => {
        if (rect.width === 0 || rect.height === 0) return;
        if (inBody) lowest = Math.max(lowest, rect.bottom - slide.top);
        const hit = parts.some(
          (part) =>
            rect.left < part.right &&
            rect.right > part.left &&
            rect.top < part.bottom &&
            rect.bottom > part.top,
        );
        if (hit) hits.push(what);
      };
      const outside = (element: Element) => ring === null || !ring.contains(element);
      for (const element of root.querySelectorAll('*')) {
        // The heading's wrapper holds the ring; its box is not something drawn.
        if (!outside(element) || (ring !== null && element.contains(ring))) continue;
        check(
          element.getBoundingClientRect(),
          `<${element.tagName.toLowerCase()} ${element.getAttribute('data-testid') ?? ''}>`,
          element.closest('.sw-body') !== null,
        );
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if (!outside(node.parentElement!)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          check(rect, `"${node.textContent}"`, node.parentElement!.closest('.sw-body') !== null);
        }
      }
      const headline = root.querySelector('h2')!;
      const size = parseFloat(getComputedStyle(headline).fontSize);
      return {
        hits,
        lowest: Math.round(lowest),
        headlineSize: size,
        headlineLines: Math.round(headline.offsetHeight / (1.08 * size)),
        headlineCut: headline.scrollWidth > headline.clientWidth,
        bodyTop: Math.round(
          root.querySelector('.sw-body')!.getBoundingClientRect().top - slide.top,
        ),
      };
    },
    { ring: IDS.ring, line: IDS.line },
  );
}

// The kicker and headline are fitted before paint, and again once a face they need has loaded.
async function settle(page: Page) {
  await fontsLoaded(page);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

const fixturesOf = (layout: string) =>
  CASES.filter(
    (c) => c.layout === layout && c.region === 'fixture' && c.legal && c.slots.position !== 'right',
  );

for (const layout of LAYOUTS) {
  test(`nothing is under the ring and the body goes no lower: ${layout}`, async ({
    mount,
    page,
  }) => {
    await stubApi(page, {});
    const fixtures = fixturesOf(layout);
    expect(fixtures.length).toBeGreaterThan(0);
    for (const c of fixtures) {
      const view = await mount(slide({ c, headline: TWO_LINES, timed: false }));
      await asBuilt(page);
      await settle(page);
      const usual = await measure(page, layout);
      expect(usual.headlineLines, `${c.fixture}: the usual headline`).toBe(2);
      for (const [name, headline] of Object.entries(HEADLINES)) {
        await view.update(slide({ c, headline, timed: true }));
        await settle(page);
        const drawn = await measure(page, layout);
        const label = `${c.fixture} ${name}`;
        expect.soft(drawn.hits, `${label}: under the ring`).toEqual([]);
        expect.soft(drawn.headlineLines, `${label}: headline lines`).toBeLessThanOrEqual(2);
        expect.soft(drawn.headlineCut, `${label}: headline cut`).toBe(false);
        expect
          .soft(drawn.lowest, `${label}: body's lowest point`)
          .toBeLessThanOrEqual(usual.lowest);
      }
      await view.unmount();
    }
  });
}

const bullets = fixturesOf('bullets')[0]!;

test('a deep dive’s pill stays on the kicker line, left of the ring', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(slide({ c: bullets, headline: HEADLINES.prose, timed: true, deepDive: true }));
  await asBuilt(page);
  await settle(page);

  await expect(page.getByTestId('bullets-kicker').getByTestId('deep-dive-pill')).toBeVisible();
  await expect(page.getByTestId('deep-dive-pill')).toHaveCount(1);
  expect((await measure(page, 'bullets')).hits).toEqual([]);
});

test('the join bar is nowhere near the ring', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      {slide({ c: bullets, headline: HEADLINES.prose, timed: true, joinBar: true })}
    </JoinProvider>,
  );
  await asBuilt(page);
  await settle(page);

  const line = (await page.getByTestId(IDS.line).boundingBox())!;
  const bar = (await page.locator('.sw-join-bar').boundingBox())!;
  expect(line.y + line.height).toBeLessThan(bar.y);
});

test('a slide drawn at thumbnail size is laid out as at full size', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(
    <div style={{ width: 1920, height: 1080, transform: 'scale(0.1)', transformOrigin: '0 0' }}>
      {slide({ c: bullets, headline: HEADLINES.prose, timed: true })}
    </div>,
  );
  await asBuilt(page);
  await settle(page);

  const fit = await page.getByTestId('bullets-headline').evaluate((h2: HTMLElement) => ({
    width: h2.offsetWidth,
    lines: Math.round(h2.offsetHeight / (1.08 * parseFloat(getComputedStyle(h2).fontSize))),
  }));
  expect(fit.width).toBeLessThanOrEqual(1240);
  expect(fit.lines).toBeLessThanOrEqual(2);
});

for (const layout of ['two-column', 'code', 'table', 'cards', 'chart']) {
  test(`screenshot: the ring on ${layout}`, async ({ mount, page }) => {
    await stubApi(page, {});
    const c = fixturesOf(layout)[0]!;
    await mount(slide({ c, headline: HEADLINES.prose, timed: true }));
    await settle(page);
    await expect(page.getByTestId(IDS.ring)).toBeVisible();
    await expect(page).toHaveScreenshot(`ring-on-${layout}.png`);
  });
}

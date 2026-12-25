import type { Page } from 'playwright/test';
import type { PreviewSlide, PreviewSlideState, PreviewView } from '../types';

export const PREVIEW_ID = 'pv_T4nq8LxW2c';

export const slide = (
  number: number,
  name: string,
  state: PreviewSlideState = 'drawn',
  over: Partial<PreviewSlide> = {},
): PreviewSlide => ({
  number,
  name,
  state,
  notes: null,
  error: null,
  warnings: [],
  picture: state === 'drawn' ? `/api/previews/${PREVIEW_ID}/slides/${number}/picture?v=1` : null,
  ...over,
});

export const preview = (slides: PreviewSlide[], over: Partial<PreviewView> = {}): PreviewView => ({
  id: PREVIEW_ID,
  pageName: 'Release numbers',
  pageId: 'pg_K3m9QaV2xR8t',
  template: 'Talk',
  state: 'done',
  deleted: 'tomorrow at 14:20',
  slides,
  ...over,
});

// One answer for a GET of the preview: the view, or a status that refuses it.
export type PreviewAnswer = PreviewView | 404 | 500;

const picture = (number: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#f6f8fc"/>` +
  `<text x="40" y="80" font-family="sans-serif" font-size="32" font-weight="bold" fill="#0f172a">Slide ${number}</text>` +
  `<rect x="40" y="130" width="480" height="40" rx="4" fill="#2f5bea"/>` +
  `<rect x="40" y="190" width="300" height="40" rx="4" fill="#2f5bea"/></svg>`;

// Answers the preview's GET with `answers` in order (the last one repeats) and each picture GET by its slide number.
// `asked` lists the requests for the preview itself; `hold` keeps their answers back until it resolves.
export async function stubPreviewApi(
  page: Page,
  answers: PreviewAnswer[],
  hold?: Promise<void>,
): Promise<{ asked: string[] }> {
  const asked: string[] = [];
  await page.route('**/api/previews/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const drawn = new RegExp(`^/api/previews/${PREVIEW_ID}/slides/(\\d+)/picture$`).exec(pathname);
    if (drawn) {
      await route.fulfill({ contentType: 'image/svg+xml', body: picture(drawn[1]) });
      return;
    }
    if (pathname !== `/api/previews/${PREVIEW_ID}`) {
      await route.fulfill({ status: 404, json: { error: 'Preview not found' } });
      return;
    }
    asked.push(pathname);
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    await hold;
    if (answer === 404) await route.fulfill({ status: 404, json: { error: 'Preview not found' } });
    else if (answer === 500) await route.fulfill({ status: 500, json: { error: 'Broken' } });
    else await route.fulfill({ json: answer });
  });
  return { asked };
}

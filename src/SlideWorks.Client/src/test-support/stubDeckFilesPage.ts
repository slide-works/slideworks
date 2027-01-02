import type { Page } from 'playwright/test';
import type { DeckPageView, LooksView } from '../api/types';
import type { DeckFileView } from '../deckFiles/types';
import { PALETTES, TEMPLATES, looksPaletteOf, looksTemplateOf } from './fixtures/lookViewOf';
import { deckPage, me } from './fixtures/screens';
import { stubApi } from './stubApi';
import { stubDeckFilesApi, type DeckFilesStub } from './stubDeckFilesApi';
import { stubDeckHub } from './stubDeckHub';
import { gate } from './gate';

// The Look panel reads the catalogue.
const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

const NAMES = [
  'exercise-4-business-model.pdf',
  'exercise-3-empathy.pdf',
  'reading-list.pdf',
  'workshop-layout.md',
  'slides.pptx',
  'handout-sources.zip',
];

// count sample files; the first goes with slides 2 and 3, the second with slide 3.
export function sampleDeckFiles(count: number): DeckFileView[] {
  const slide = (number: number) => ({ id: deckPage.slides[number - 1].id, number });
  return Array.from({ length: count }, (_, i) => {
    const name = NAMES[i] ?? `handout-${i + 1}.pdf`;
    return {
      id: `df_Sample${i + 1}`,
      name,
      kind: name.split('.').pop()!.toUpperCase(),
      size: '1.2 MB',
      audience: false,
      note: null,
      slides: i === 0 ? [slide(2), slide(3)] : i === 1 ? [slide(3)] : [],
      version: 1,
    };
  });
}

type Scene = {
  // How many files the deck has: 0, 6 or 20.
  files?: number;
  // The page's view, over the sample deck's.
  view?: Partial<DeckPageView>;
  answers?: DeckFilesStub['answers'];
};

// The deck page of the sample deck, its files on stubDeckFilesApi. For DeckFilesHarness, at `route`.
export async function stubDeckFilesPage(page: Page, { files = 6, view, answers }: Scene = {}) {
  const deckPath = `/api/decks/${deckPage.id}`;
  const hub = await stubDeckHub(page);
  await stubApi(page, {
    '/api/me': { json: me },
    [`${deckPath}/feedback`]: { json: { slides: [] } },
    '/api/looks': { json: looks },
  });
  await page.route(`**${deckPage.look.logo!.url}`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  const api = await stubDeckFilesApi(page, {
    files: { items: sampleDeckFiles(files), max: 20, bytesMax: 52428800 },
    slides: deckPage.slides.map(({ id, number }) => ({ id, number })),
    answers,
  });
  // Added by someone else, after the stub's own.
  const others: DeckFileView[] = [];
  let reads = 0;
  let held: { opened: Promise<void> } | null = null;
  await page.route(`**${deckPath}`, async (route) => {
    reads += 1;
    const now = api.view();
    const json = {
      ...deckPage,
      ...view,
      files: { ...now, items: [...now.items, ...others] },
    };
    const wait = held;
    held = null;
    if (wait) await wait.opened;
    await route.fulfill({ json });
  });
  return {
    api,
    hub,
    deckId: deckPage.id,
    route: { hooksConfig: { route: `/decks/${deckPage.id}` } },
    others,
    reads: () => reads,
    // The next read is answered with the deck as it is when asked, once release() is called.
    holdNextRead: () => {
      const next = gate();
      held = next;
      return next.release;
    },
  };
}

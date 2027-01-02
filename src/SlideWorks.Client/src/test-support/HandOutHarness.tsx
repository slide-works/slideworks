import type { Page } from 'playwright/test';
import type { DeckFilesView, PresenterFile } from '../deckFiles/types';
import type { PresentationState } from '../presentation/types';
import { deckFiles } from './fixtures/screens';
import { liveViewOf, quickPollHarness } from './QuickPollHarness';
import { stubDeckFilesApi, type DeckFilesStub } from './stubDeckFilesApi';

// Component tests only (SW-569 C9): the presenter window or the phone remote with files to hand out, over a scripted hub.
// The view's handedOut follows the hand-out route, as the server's does.
//
//   const talk = await handOutHarness(page, { screen: 'remote' });
//   await mount(<AppRoutes />, talk.route);
//   await talk.ready();
//
// Give `test.use(PHONE)` for the remote, and a tablet's viewport and touch for the tablet window.

// The slide the sample file goes with.
export const FILE_SLIDE = 3;

export type HandOutHarnessOptions = {
  screen: 'presenter' | 'remote';
  // PresenterView.files; none leaves the member off, as the server does. The sample file, on FILE_SLIDE, when left out.
  files?: PresenterFile[];
  // The presenter's slide as the screen joins. Default FILE_SLIDE.
  slide?: number;
  // The deck is live (GET /live and the hand-out route). Default true.
  live?: boolean;
  // Changes the presentation state the screen joins with.
  state?: Partial<PresentationState>;
  // The hand-out route's answers, as stubDeckFilesApi takes them.
  answers?: DeckFilesStub['answers'];
};

// A presenter's file as the deck page's routes hold it.
const asDeckFiles = (files: PresenterFile[]): DeckFilesView => ({
  max: 20,
  bytesMax: 50 * 1024 * 1024,
  items: files.map(({ id, name, size, audience, note, slides }) => ({
    id,
    name,
    kind: 'PDF',
    size,
    audience,
    note,
    slides: slides.map((number) => ({ id: `slide-${number}`, number })),
    version: 1,
  })),
});

export async function handOutHarness(
  page: Page,
  {
    screen,
    files = deckFiles.presenterFiles,
    slide = FILE_SLIDE,
    live = true,
    state,
    answers,
  }: HandOutHarnessOptions,
) {
  const talk = await quickPollHarness(page, { screen, live, slide, state });
  const api = await stubDeckFilesApi(page, { files: asDeckFiles(files), live, answers });
  const elsewhere = new Set<string>();
  let reads = 0;
  let readsFail = false;
  let session = 1;
  await page.route(`**/api/decks/${talk.deckId}/live`, (route) =>
    route.fulfill({
      json: { ...liveViewOf(talk.view, live), sessionId: live ? `session-${session}` : null },
    }),
  );
  await page.route(`**/api/decks/${talk.deckId}/presenter`, (route) => {
    reads += 1;
    if (readsFail) return route.fulfill({ status: 500, json: {} });
    const now = files.map((file) => ({
      ...file,
      handedOut: file.handedOut || api.handedOut.has(file.id) || elsewhere.has(file.id),
    }));
    return route.fulfill({ json: { ...talk.view, ...(now.length ? { files: now } : {}) } });
  });

  return {
    ...talk,
    // Each write asked of the deck's file routes, such as "POST /df_x/hand-out".
    writes: api.writes,
    // The ids handed out by presses on this page.
    handedOut: api.handedOut,
    // How many times the presenter view was asked for.
    reads: () => reads,
    // Later reads of the presenter view fail.
    failReads() {
      readsFail = true;
    },
    // Another screen hands the file out. No event is sent.
    handOutElsewhere(fileId: string) {
      elsewhere.add(fileId);
    },
    // The talk ends and a new one starts, with nothing handed out in it. The screen hears of it when its connection
    // comes back.
    newSession() {
      session += 1;
      api.handedOut.clear();
      elsewhere.clear();
      talk.hub.drop();
    },
    // The event the server sends after a hand out or a change to the deck's files.
    filesChanged() {
      talk.hub.push({ type: 'filesChanged', deckId: talk.deckId });
    },
  };
}

import type { Page } from 'playwright/test';
import quickPolls from '@contracts/screens/quick-polls.json' with { type: 'json' };
import { SAMPLE_IMAGE_ID } from './fixtures/layoutSlots';
import { emptyTalkList } from './fixtures/talkResults';

type StubbedResponse = { status?: number; json?: unknown } | 'network-down';

// The addresses the test data gives people's pictures and the deck logo. Nothing else answers them, so a screenshot
// would show a broken image.
const PICTURES =
  /^https:\/\/slideworks\.example\/avatars\/|\/api\/people\/[^/]+\/photo\/[^/]+$|\/api\/images\/img_logo0001$/;
const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#8a9bb8"/></svg>';
// The deck page asks for the last talk's quick polls. None unless a test says otherwise.
const QUICK_POLLS = /\/api\/decks\/[^/]+\/quick-polls$/;
// And for the talks with results, to link to them. None unless a test says otherwise.
const RESULTS = /\/api\/decks\/[^/]+\/results$/;

// A video slide's poster and player, which come from YouTube. The poster is the size of a real one.
const POSTER =
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#8a9bb8"/></svg>';

// For a spec that draws a video slide without stubApi, which calls this too. On the context, for the same reason as the
// pictures below.
export async function stubYouTube(page: Page) {
  await page
    .context()
    .route('https://i.ytimg.com/**', (route) =>
      route.fulfill({ body: POSTER, contentType: 'image/svg+xml' }),
    );
  await page
    .context()
    .route('https://www.youtube-nocookie.com/**', (route) =>
      route.fulfill({ body: '<!doctype html><p>Video player</p>', contentType: 'text/html' }),
    );
}

// Answers API calls at the network boundary in component tests, so the page
// under test makes its real requests and renders the real responses. Keys are
// paths such as '/api/me'. The sample image and the test data's pictures are always served, and so are
// YouTube's poster and player, and empty lists of quick polls and of talks with results.
export async function stubApi(page: Page, responses: Record<string, StubbedResponse>) {
  // On the context, so a test's own page.route for one of these wins whether it comes before or after this call.
  await page
    .context()
    .route(PICTURES, (route) => route.fulfill({ body: SQUARE, contentType: 'image/svg+xml' }));
  await stubYouTube(page);
  await page.context().route(QUICK_POLLS, (route) => route.fulfill({ json: quickPolls.emptyList }));
  await page.context().route(RESULTS, (route) => route.fulfill({ json: emptyTalkList }));
  await page.route(`**/api/images/${SAMPLE_IMAGE_ID}`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  for (const [path, response] of Object.entries(responses)) {
    await page.route(`**${path}`, (route) =>
      response === 'network-down'
        ? route.abort('connectionrefused')
        : route.fulfill({ status: response.status ?? 200, json: response.json ?? {} }),
    );
  }
}

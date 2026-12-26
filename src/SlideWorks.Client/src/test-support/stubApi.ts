import type { Page } from 'playwright/test';
import { SAMPLE_IMAGE_ID } from './fixtures/layoutSlots';

type StubbedResponse = { status?: number; json?: unknown } | 'network-down';

// The addresses the test data gives people's pictures and the deck logo. Nothing else answers them, so a screenshot
// would show a broken image.
const PICTURES =
  /^https:\/\/slideworks\.example\/avatars\/|\/api\/people\/[^/]+\/photo\/[^/]+$|\/api\/images\/img_logo0001$/;
const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#8a9bb8"/></svg>';

// Answers API calls at the network boundary in component tests, so the page
// under test makes its real requests and renders the real responses. Keys are
// paths such as '/api/me'. The sample image and the test data's pictures are always served.
export async function stubApi(page: Page, responses: Record<string, StubbedResponse>) {
  // On the context, so a test's own page.route for a picture wins whether it comes before or after this call.
  await page
    .context()
    .route(PICTURES, (route) => route.fulfill({ body: SQUARE, contentType: 'image/svg+xml' }));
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

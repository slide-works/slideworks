// Answers for the admin and agent pages that need models, logs, syncs or an OAuth client the test app doesn't have:
// the server's own samples in src/contracts/screens, with long names put in where a phone would feel them.
import { readFile } from 'node:fs/promises';

const LONG_HOST =
  'http://llm-translategemma-twelve-billion-instruct.translation-models.svc.cluster.local:8080';
const LONG_TITLE =
  'Internationalisationandlocalisationreadinessreview for the Northwind Harbour fulfilment teams';

const sample = async (root, name) =>
  JSON.parse(await readFile(`${root}/src/contracts/screens/${name}.json`, 'utf8'));

export async function stubAdmin(page, root) {
  const translations = await sample(root, 'admin-translations-openrouter');
  if (translations.models[0]) translations.models[0].endpoint = LONG_HOST;
  translations.openRouterKeySet = true;
  const talk = await sample(root, 'admin-translation-log-talk');
  talk.deckTitle = LONG_TITLE;
  const log = await sample(root, 'admin-translation-log');
  if (log.talks?.[0]) log.talks[0].deckTitle = LONG_TITLE;
  const consent = await sample(root, 'consent');
  const picture = await readFile(
    `${root}/src/SlideWorks.Client/src/test-support/fixtures/sample-image.png`,
  );
  const answers = {
    '/api/admin/translations': translations,
    '/api/admin/speech': await sample(root, 'admin-speech'),
    '/api/admin/translation-log': log,
    '/api/admin/directory': await sample(root, 'admin-directory'),
    '/api/previews/pv_phonecheck': await sample(root, 'page-preview'),
    '/api/oauth/consent/phone-check': consent,
  };
  const review = await sample(root, 'layout-review');
  await page.route(
    (url) => /^\/api\/templates\/[^/]+\/layouts\/[^/]+\/review$/.test(url.pathname),
    (route) => route.fulfill({ json: review }),
  );
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const { pathname } = new URL(route.request().url());
      if (route.request().method() !== 'GET') return route.fallback();
      if (/^\/api\/previews\/.+\/picture$/.test(pathname)) {
        return route.fulfill({ body: picture, contentType: 'image/png' });
      }
      if (pathname.startsWith('/api/admin/translation-log/')) return route.fulfill({ json: talk });
      const answer = answers[pathname];
      return answer ? route.fulfill({ json: answer }) : route.fallback();
    },
  );
}

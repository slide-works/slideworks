import type { Page } from 'playwright/test';
import type { TranslationsChange, TranslationsView } from '../translations/card/translationsView';
import { translationsSample } from './fixtures/translationsView';

// A scripted failure for one of the two routes: the status and the server's message ({ error }).
export type StubbedTranslationsFailure = { status: number; message: string };

export type StubTranslationsOptions = {
  // What GET answers. Default: the translations.json sample.
  view?: TranslationsView;
  // Fail every GET, or every PUT, with this status and message instead.
  failGet?: StubbedTranslationsFailure;
  failPut?: StubbedTranslationsFailure;
};

// Answers GET and PUT /api/decks/{id}/translations (SW-886 K7) for deckId at the network boundary. GET answers the view;
// PUT records its body and answers the view unchanged (the stub doesn't apply the change). Either can be told to fail
// with a status and message, as the server's { error } body. Returns the PUT bodies in order and a setter for the view.
export async function stubTranslationsApi(
  page: Page,
  deckId: string,
  { view = translationsSample, failGet, failPut }: StubTranslationsOptions = {},
) {
  let current = structuredClone(view);
  const puts: TranslationsChange[] = [];
  const path = `/api/decks/${encodeURIComponent(deckId)}/translations`;

  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const request = route.request();
      if (request.method() === 'PUT') {
        puts.push(request.postDataJSON() as TranslationsChange);
        if (failPut !== undefined)
          return route.fulfill({ status: failPut.status, json: { error: failPut.message } });
        return route.fulfill({ status: 200, json: current });
      }
      if (failGet !== undefined)
        return route.fulfill({ status: failGet.status, json: { error: failGet.message } });
      return route.fulfill({ status: 200, json: current });
    },
  );

  return {
    // Each PUT body the page sent, in order, failed ones included.
    puts,
    // Replaces what the next GET and PUT answer, as another editor or an agent would change it.
    setView(next: TranslationsView) {
      current = structuredClone(next);
    },
  };
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { languageFromSegment, languageSegment } from '@slideworks/core/i18n';
import type { DeckPlayView } from '../api/types';
import { drawingsSettled } from '../drawings/settled';
import { deepDivesOf } from '../look/deepDivesOf';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { measureSlide } from '../checks/measureSlide';
import type { SlideFinding } from '../checks/types';
import { JoinProvider } from '../slides/JoinContext';
import { SlideRenderer } from '../slides/SlideRenderer';
import type { SlideDeck } from '../slides/slots';

const TOKEN_HEADER = 'X-Render-Token';
const TOKEN_MISSING = 'Render token missing';
const NOT_FOUND = 'Deck not found';

type Load =
  | { state: 'loading' }
  | { state: 'loaded'; view: DeckPlayView }
  | { state: 'failed'; error: string };

// The API's { error } text, or the status when the body has none.
async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed (${response.status})`;
}

// POST /api/render/{id}/session first, so <img> requests carry the sw_render
// cookie, then GET /{lang}/api/render/{id}, with the language the page's path
// names (K9, C10). Both send the token as X-Render-Token; the session never carries
// the language. Neither goes through the signed-in API client, so a 401 never
// redirects.
async function loadDeck(id: string, token: string, language: string | null): Promise<Load> {
  const headers = { [TOKEN_HEADER]: token };
  const path = `/api/render/${encodeURIComponent(id)}`;
  const session = await fetch(`${path}/session`, { method: 'POST', headers });
  if (!session.ok) return { state: 'failed', error: await errorOf(session) };
  const response = await fetch(`${languageSegment(language)}${path}`, { headers });
  if (!response.ok) return { state: 'failed', error: await errorOf(response) };
  return { state: 'loaded', view: (await response.json()) as DeckPlayView };
}

// /render/:id/:n: one slide at exactly 1920×1080 with every step revealed and
// no player UI, for an agent to screenshot (SW-2 L9, D21). Outside the sign-in
// gate and with no realtime subscription. The render token comes only from the
// fragment (#token=…), never the query string, and is removed from the address
// bar at once. The path's language (/th/render/{id}/{n}) asks for the slide in
// that language (K9). data-ready="true" is set once fonts and images have loaded, or
// data-checks (the measured findings as JSON) is written with it. A failed load
// sets data-error with the reason, which is also drawn as text in the root so a
// screenshot of a failed page shows why.
export function RenderPage() {
  const { id = '', n, lang } = useParams();
  const hash = useLocation().hash;
  const language = lang === undefined ? null : languageFromSegment(lang);
  const unknownLanguage = lang !== undefined && language === null;
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token'));
  const [load, setLoad] = useState<Load>(() =>
    unknownLanguage
      ? { state: 'failed', error: NOT_FOUND }
      : token
        ? { state: 'loading' }
        : { state: 'failed', error: TOKEN_MISSING },
  );
  const [ready, setReady] = useState<
    { ok: true; checks: SlideFinding[] } | { ok: false; error: string } | null
  >(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  useEffect(() => {
    if (!token || unknownLanguage) return;
    let live = true;
    loadDeck(id, token, language).then(
      (result) => live && setLoad(result),
      () => live && setLoad({ state: 'failed', error: 'Network error' }),
    );
    return () => {
      live = false;
    };
  }, [id, token, language, unknownLanguage]);

  const view = load.state === 'loaded' ? load.view : null;
  const slide = view?.slides.find((s) => String(s.number) === n) ?? null;
  const slideDeck = useMemo<SlideDeck | null>(
    () =>
      view && {
        title: view.title,
        author: view.author,
        parts: view.parts,
        look: view.look,
        deepDives: deepDivesOf(view.slides),
      },
    [view],
  );

  useEffect(() => {
    const element = root.current;
    if (!slide || !element) return;
    let live = true;
    nextFrame()
      .then(() => fontsSettled(view?.look))
      .then(() => imagesLoaded(element))
      .then(() => drawingsSettled(element))
      .then(() => {
        const frame = element.querySelector<HTMLElement>('[data-testid="slide-frame"]');
        if (!frame || !slide) throw new Error('Rendering failed: no slide frame');
        return measureSlide(frame, slide.number);
      })
      .then(
        (checks) => live && setReady({ ok: true, checks }),
        (error: Error) => live && setReady({ ok: false, error: error.message }),
      );
    return () => {
      live = false;
    };
  }, [slide, view]);

  const error =
    load.state === 'failed'
      ? load.error
      : view && !slide
        ? `No slide ${n ?? ''}`
        : ready && !ready.ok
          ? ready.error
          : undefined;

  return (
    <div
      ref={root}
      data-testid="render-slide"
      data-deck-id={id}
      data-slide={n}
      data-ready={ready?.ok && !error ? 'true' : undefined}
      data-checks={ready?.ok && !error ? JSON.stringify(ready.checks) : undefined}
      data-error={error}
      className="overflow-hidden"
      style={{ width: 1920, height: 1080 }}
    >
      {error !== undefined && (
        <p data-testid="render-error" className="m-0 p-16 text-5xl">
          {error}
        </p>
      )}
      {!error && slide && slideDeck && view && (
        <JoinProvider deckId={view.id} join={view.join} owner={false}>
          <SlideRenderer
            slide={slide}
            deck={slideDeck}
            total={view.slides.length}
            step={slide.steps}
            still
          />
        </JoinProvider>
      )}
    </div>
  );
}

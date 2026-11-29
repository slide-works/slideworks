import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import type { DeckPlayView } from '../api/types';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { deepDivesOf } from '../look/deepDivesOf';
import { PlayerSlide } from '../player/PlayerSlide';
import { CANVAS_HEIGHT, CANVAS_WIDTH, useCanvasScale } from '../player/useCanvasScale';
import type { SlideDeck } from '../slides/slots';

const TOKEN_HEADER = 'X-Render-Token';

type Position = { slide: number; step: number; black: boolean };
type Load = { state: 'loading' } | { state: 'loaded'; view: DeckPlayView } | { state: 'failed' };

type ToApp =
  | { type: 'ready'; slides: number }
  | { type: 'shown'; slide: number; step: number }
  | { type: 'expired' };

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(data: string): void };
  }
}

const post = (message: ToApp) => window.ReactNativeWebView?.postMessage(JSON.stringify(message));

// The render API answers a missing, forged, other-deck or expired token with a 404 (the same as an unknown deck), and a
// 401 where something does sit in front of it. Either way the token was refused, and the app mints a new link.
const REFUSED = [401, 404];

// POST /api/render/{id}/session first, so <img> requests carry the sw_render cookie, then GET /api/render/{id}, both with
// the token as X-Render-Token. Neither goes through the signed-in API client, so a refusal never redirects.
async function loadDeck(id: string, token: string): Promise<Load> {
  const headers = { [TOKEN_HEADER]: token };
  const path = `/api/render/${encodeURIComponent(id)}`;
  const session = await fetch(`${path}/session`, { method: 'POST', headers });
  if (REFUSED.includes(session.status)) {
    post({ type: 'expired' });
    return { state: 'failed' };
  }
  if (!session.ok) return { state: 'failed' };
  // no-store, so a reload from the app is always a fresh read of the deck.
  const response = await fetch(path, { headers, cache: 'no-store' });
  if (REFUSED.includes(response.status)) {
    post({ type: 'expired' });
    return { state: 'failed' };
  }
  if (!response.ok) return { state: 'failed' };
  return { state: 'loaded', view: (await response.json()) as DeckPlayView };
}

type Command = { type: 'show'; slide: number; step: number; black: boolean } | { type: 'reload' };

// The app's message: a JSON string (iOS and Android both deliver the string the app sent), or null when it isn't one of ours.
function commandOf(data: unknown): Command | null {
  let parsed: unknown = data;
  if (typeof data === 'string') {
    try {
      parsed = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const m = parsed as Record<string, unknown>;
  if (m.type === 'reload') return { type: 'reload' };
  if (
    m.type === 'show' &&
    Number.isInteger(m.slide) &&
    Number.isInteger(m.step) &&
    typeof m.black === 'boolean'
  ) {
    return { type: 'show', slide: m.slide as number, step: m.step as number, black: m.black };
  }
  return null;
}

// /render/:id/speaker, the page the app's two speaker WebViews load (SW-884 L7): one slide filling the viewport, shown at
// the slide and step the app sends. No sign-in; the token comes from the fragment (#token=…) and stays there, because the
// app locks the WebView to this exact address and a reload needs it. It never navigates.
export function SpeakerViewPage() {
  const { id = '' } = useParams();
  const hash = useLocation().hash;
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token'));
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [position, setPosition] = useState<Position>({ slide: 1, step: 0, black: false });
  // Bumps on every show, so a repeated show of the same place is answered too.
  const [shows, setShows] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const canvasFit = useCanvasScale(stage);
  const view = load.state === 'loaded' ? load.view : null;

  useEffect(() => {
    if (!token) {
      post({ type: 'expired' });
      return;
    }
    let live = true;
    loadDeck(id, token).then(
      (result) => live && setLoad(result),
      () => live && setLoad({ state: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [id, token, attempt]);

  useEffect(() => {
    if (view) post({ type: 'ready', slides: view.slides.length });
  }, [view]);

  const slideCount = view?.slides.length ?? 0;
  const stepCounts = useMemo(() => view?.slides.map((s) => s.steps) ?? [], [view]);

  useEffect(() => {
    // iOS delivers to window, Android to document; one message is handled once even if it reaches both.
    const handled = new WeakSet<Event>();
    const onMessage = (event: Event) => {
      if (handled.has(event)) return;
      handled.add(event);
      // The app's messages have no source (a bridge-made event) or come from this window. A frame embedded in a slide
      // has its own window as source, and may not move the slide.
      const source = (event as MessageEvent).source;
      if (source !== null && source !== window) return;
      const command = commandOf((event as MessageEvent).data);
      if (!command) return;
      if (command.type === 'reload') {
        setAttempt((n) => n + 1);
        return;
      }
      if (slideCount === 0 || command.slide < 1 || command.slide > slideCount) return;
      const step = Math.min(Math.max(command.step, 0), stepCounts[command.slide - 1] ?? 0);
      setPosition({ slide: command.slide, step, black: command.black });
      setShows((n) => n + 1);
    };
    window.addEventListener('message', onMessage);
    document.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('message', onMessage);
    };
  }, [slideCount, stepCounts]);

  // After the commit that drew the slide, tell the app what is on screen.
  useEffect(() => {
    if (shows > 0) post({ type: 'shown', slide: position.slide, step: position.step });
  }, [shows, position.slide, position.step]);

  const deck = useMemo<SlideDeck | null>(
    () =>
      view && {
        title: view.title,
        author: view.author,
        parts: view.parts,
        look: view.look,
        deepDives: deepDivesOf(view.slides),
        interactive: false,
      },
    [view],
  );
  const shown = view?.slides.find((s) => s.number === position.slide) ?? null;

  return (
    <div
      ref={stage}
      data-testid={CAPTIONS_TEST_IDS.speakerViewPage}
      data-slide={view ? position.slide : undefined}
      data-step={view ? position.step : undefined}
      data-black={position.black ? 'true' : undefined}
      className="fixed inset-0 overflow-hidden bg-black"
    >
      {view && deck && shown && !position.black && (
        <div
          aria-hidden
          inert
          className="absolute overflow-hidden"
          style={{
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            left: canvasFit?.left,
            top: canvasFit?.top,
            transformOrigin: '0 0',
            transform: canvasFit ? `scale(${canvasFit.scale})` : undefined,
            visibility: canvasFit ? undefined : 'hidden',
          }}
        >
          <PlayerSlide slide={shown} deck={deck} total={slideCount} active step={position.step} />
        </div>
      )}
    </div>
  );
}

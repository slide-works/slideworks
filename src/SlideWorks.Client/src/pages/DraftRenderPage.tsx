import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { DeckPlayView } from '../api/types';
import type { SlideFinding } from '../checks/types';
import { measureSlide } from '../checks/measureSlide';
import { drawingsSettled } from '../drawings/settled';
import { deepDivesOf } from '../look/deepDivesOf';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { ImageSrcContext } from '../slides/ImageSrcContext';
import { JoinProvider } from '../slides/JoinContext';
import { SlideRenderer } from '../slides/SlideRenderer';
import type { SlideDeck } from '../slides/slots';

const TOKEN_HEADER = 'X-Render-Token';
const TOKEN_MISSING = 'Render token missing';

type Refusal = { number: number; layout: string; error: string };
type Draft = { view: DeckPlayView; refused: Refusal[] };
type Load =
  | { state: 'waiting' }
  | { state: 'loaded'; run: number; draft: Draft; only: number | undefined }
  | { state: 'failed'; error: string };
type Images = { names: string[]; urls: Map<string, string> };

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed (${response.status})`;
}

// The session first, so the template's fonts and logos can be read with the sw_render cookie; then the slides. Only the
// image files' names are sent, with any names slides.json says exist beyond them.
async function loadDraft(
  token: string,
  template: string,
  version: number,
  file: File,
  images: string[],
  run: number,
): Promise<Load> {
  let written: { title?: unknown; slides?: unknown; only?: number; images?: string[] };
  try {
    written = JSON.parse(await file.text()) as typeof written;
  } catch {
    return { state: 'failed', error: 'slides.json is not JSON' };
  }
  const headers = { [TOKEN_HEADER]: token };
  const subject = encodeURIComponent(`draft:${template}@${version}`);
  const session = await fetch(`/api/render/${subject}/session`, { method: 'POST', headers });
  if (!session.ok) return { state: 'failed', error: await errorOf(session) };
  const response = await fetch('/api/render/draft', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      template,
      version,
      title: written.title,
      slides: written.slides,
      images: [...new Set([...images, ...(written.images ?? [])])],
    }),
  });
  if (!response.ok) return { state: 'failed', error: await errorOf(response) };
  const draft = (await response.json()) as Draft;
  return { state: 'loaded', run, draft, only: written.only };
}

type SlideProps = {
  view: DeckPlayView;
  deck: SlideDeck;
  slide: DeckPlayView['slides'][number];
  total: number;
  onSettled: (number: number) => void;
};

// One accepted slide, ready once its fonts and images have loaded and it has been measured.
function DraftSlide({ view, deck, slide, total, onSettled }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<
    { ok: true; checks: SlideFinding[] } | { ok: false; error: string } | null
  >(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let live = true;
    nextFrame()
      .then(() => fontsSettled(view.look))
      .then(() => imagesLoaded(element))
      .then(() => drawingsSettled(element))
      .then(() => {
        const frame = element.querySelector<HTMLElement>('[data-testid="slide-frame"]');
        if (!frame) throw new Error('Rendering failed: no slide frame');
        return measureSlide(frame, slide.number);
      })
      .then(
        (checks) => {
          if (!live) return;
          setResult({ ok: true, checks });
          onSettled(slide.number);
        },
        (error: Error) => {
          if (!live) return;
          setResult({ ok: false, error: error.message });
          onSettled(slide.number);
        },
      );
    return () => {
      live = false;
    };
  }, [slide, view, onSettled]);

  return (
    <div
      ref={root}
      data-testid="draft-slide"
      data-slide={slide.number}
      data-layout={slide.layout}
      data-ready={result?.ok ? 'true' : undefined}
      data-checks={result?.ok ? JSON.stringify(result.checks) : undefined}
      data-error={result && !result.ok ? result.error : undefined}
      className="overflow-hidden"
      style={{ width: 1920, height: 1080 }}
    >
      <SlideRenderer slide={slide} deck={deck} total={total} step={slide.steps} still />
    </div>
  );
}

// The accepted and refused slides of one reading of slides.json, in the order written; with `only`, just that one of them,
// though the deck it is drawn in still has them all.
function DraftSlides({
  draft,
  only,
  images,
  onAllSettled,
}: {
  draft: Draft;
  only: number | undefined;
  images: Images;
  onAllSettled: () => void;
}) {
  const { view, refused } = draft;
  const [settled, setSettled] = useState<ReadonlySet<number>>(new Set());
  const onSettled = useCallback(
    (number: number) => setSettled((done) => new Set(done).add(number)),
    [],
  );
  const imageSrc = useCallback(
    (name: string) => images.urls.get(name) ?? `missing:${encodeURIComponent(name)}`,
    [images],
  );
  const deck = useMemo<SlideDeck>(
    () => ({
      title: view.title,
      author: view.author,
      parts: view.parts,
      look: view.look,
      deepDives: deepDivesOf(view.slides),
    }),
    [view],
  );
  const total = view.slides.length + refused.length;
  const asked = (number: number) => only === undefined || number === only;
  const mounted = view.slides.filter((slide) => asked(slide.number));

  useEffect(() => {
    if (settled.size === mounted.length) onAllSettled();
  }, [settled, mounted.length, onAllSettled]);

  const rows = [
    ...mounted.map((slide) => ({ number: slide.number, slide, refusal: null })),
    ...refused
      .filter((refusal) => asked(refusal.number))
      .map((refusal) => ({ number: refusal.number, slide: null, refusal })),
  ].sort((a, b) => a.number - b.number);

  return (
    <ImageSrcContext value={imageSrc}>
      <JoinProvider deckId={view.id} join={view.join} owner={false}>
        {rows.map(({ number, slide, refusal }) =>
          slide ? (
            <DraftSlide
              key={number}
              view={view}
              deck={deck}
              slide={slide}
              total={total}
              onSettled={onSettled}
            />
          ) : (
            <div
              key={number}
              data-testid="draft-slide"
              data-slide={number}
              data-layout={refusal.layout}
              data-error={refusal.error}
            >
              <p className="m-0 p-4 text-2xl">
                Slide {number}: {refusal.error}
              </p>
            </div>
          ),
        )}
      </JoinProvider>
    </ImageSrcContext>
  );
}

// /render/draft#token=…&template=…&version=… (SW-1600 C3): an agent's slides.json and image files, chosen through the
// two file inputs, drawn at 1920×1080 with every step revealed, for the agent to screenshot. Outside the sign-in gate.
// The token comes only from the fragment and is removed from the address bar at once. data-settled="true" on the page
// is set once every slide it draws is ready or has its error, or the load failed and data-error says why. The server's
// engine also writes `only` (the one slide to draw) and `images` (names that exist beyond the files chosen) into
// slides.json.
export function DraftRenderPage() {
  const hash = useLocation().hash;
  const [params] = useState(() => new URLSearchParams(hash.slice(1)));
  const token = params.get('token');
  const template = params.get('template') ?? '';
  const version = Number(params.get('version') ?? 0);
  const [images, setImages] = useState<Images>(() => ({ names: [], urls: new Map() }));
  const [file, setFile] = useState<File | null>(null);
  const [load, setLoad] = useState<Load>(() =>
    token ? { state: 'waiting' } : { state: 'failed', error: TOKEN_MISSING },
  );
  const [drawnRun, setDrawnRun] = useState(0);
  const runs = useRef(0);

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
    if (!token || !file) return;
    let live = true;
    const run = ++runs.current;
    loadDraft(token, template, version, file, images.names, run).then(
      (result) => live && setLoad(result),
      () => live && setLoad({ state: 'failed', error: 'Network error' }),
    );
    return () => {
      live = false;
    };
  }, [token, template, version, file, images]);

  const run = load.state === 'loaded' ? load.run : 0;
  const onAllSettled = useCallback(() => setDrawnRun(run), [run]);
  const settled = load.state === 'failed' || (run > 0 && drawnRun === run);
  const error = load.state === 'failed' ? load.error : undefined;

  // A new choice of files starts over, unless there is no token to read them with.
  const startOver = () => {
    if (token) setLoad({ state: 'waiting' });
  };

  return (
    <div data-testid="draft-page" data-settled={settled ? 'true' : undefined} data-error={error}>
      <label className="block p-2">
        Images
        <input
          type="file"
          multiple
          data-testid="draft-images"
          onChange={(event) => {
            startOver();
            const chosen = Array.from(event.target.files ?? []);
            setImages({
              names: chosen.map((image) => image.name),
              urls: new Map(chosen.map((image) => [image.name, URL.createObjectURL(image)])),
            });
          }}
        />
      </label>
      <label className="block p-2">
        slides.json
        <input
          type="file"
          accept=".json,application/json"
          data-testid="draft-slides"
          onChange={(event) => {
            startOver();
            setFile(event.target.files?.[0] ?? null);
          }}
        />
      </label>
      {error !== undefined && <p className="m-0 p-16 text-5xl">{error}</p>}
      {load.state === 'loaded' && (
        <DraftSlides
          key={load.run}
          draft={load.draft}
          only={load.only}
          images={images}
          onAllSettled={onAllSettled}
        />
      )}
    </div>
  );
}

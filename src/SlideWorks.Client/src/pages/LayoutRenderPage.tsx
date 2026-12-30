import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { SlideRenderer } from '../slides/SlideRenderer';
import { lowContrastItemsOf } from '../templates/review/contrast';
import { measureRenders } from '../templates/review/measure';
import { reviewDeck, reviewLook, reviewSlide } from '../templates/review/reviewSlide';
import { overflowItemsOf, type Box } from '../templates/review/safeArea';
import { cssText } from '../templates/review/sourceText';
import type { ReviewRender } from '../templates/review/testIds';
import { undrawnValuesOf } from '../templates/review/undrawnValues';
import type { LayoutReviewView, TemplateAsset, TemplateManifest } from '../templates/types';

const TOKEN_HEADER = 'X-Render-Token';
const TOKEN_MISSING = 'Render token missing';
const FRAME = '[data-testid="slide-frame"]';

type Subject = {
  draft: { manifest: TemplateManifest; assets: TemplateAsset[] };
  review: LayoutReviewView;
};

// One finding as check_layout answers it (LayoutFinding on the server).
export type LayoutFinding = {
  check: 'drawn' | 'safeArea' | 'contrast';
  render: ReviewRender;
  element: string | null;
  box: Box | null;
  message: string;
};

type State =
  | { phase: 'waiting' }
  | { phase: 'drawing'; subject: Subject }
  | { phase: 'done'; subject: Subject; result: string }
  | { phase: 'failed'; error: string };

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed (${response.status})`;
}

// The session first, so the draft's fonts, logos and art can be read with the sw_render cookie.
async function load(token: string, template: string, version: number, file: File): Promise<State> {
  const session = await fetch(
    `/api/render/${encodeURIComponent(`draft:${template}@${version}`)}/session`,
    { method: 'POST', headers: { [TOKEN_HEADER]: token } },
  );
  if (!session.ok) return { phase: 'failed', error: await errorOf(session) };
  return { phase: 'drawing', subject: JSON.parse(await file.text()) as Subject };
}

// What the review page would list, by check. A class reads as its author wrote it.
function findingsIn(root: HTMLElement, review: LayoutReviewView): LayoutFinding[] {
  const found = measureRenders(
    review.surface,
    (render) => root.querySelector<HTMLElement>(`[data-render="${render}"] ${FRAME}`),
    overflowItemsOf,
    lowContrastItemsOf,
  );
  const line = (
    check: LayoutFinding['check'],
    render: ReviewRender,
    item: { element: string | null; box?: Box | null; message: string },
  ): LayoutFinding => ({
    check,
    render,
    element: item.element === null ? null : cssText(item.element),
    box: item.box ?? null,
    message: cssText(item.message),
  });
  return [
    ...found.undrawn.map((message, index) =>
      line('drawn', found.notDrawn[index], { element: null, message }),
    ),
    ...found.overflow.map((item) => line('safeArea', 'maximum', item)),
    ...found.light.map((item) => line('contrast', 'sample', item)),
    ...found.dark.map((item) =>
      line('contrast', review.surface === 'either' ? 'dark' : 'sample', item),
    ),
  ];
}

// The renders the checks read, at the canvas's own size, one under the other.
function Renders({ subject, onDone }: { subject: Subject; onDone: (state: State) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const { draft, review } = subject;
  const look = useMemo(() => reviewLook(draft, review), [draft, review]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let live = true;
    nextFrame()
      .then(() => fontsSettled(look))
      .then(() => imagesLoaded(element))
      .then(nextFrame)
      .then(() =>
        JSON.stringify({
          findings: findingsIn(element, review),
          notChecked: undrawnValuesOf(review.layout.slots, [review.sample, review.maximum]),
        }),
      )
      .then(
        (result) => live && onDone({ phase: 'done', subject, result }),
        (error: Error) => live && onDone({ phase: 'failed', error: error.message }),
      );
    return () => {
      live = false;
    };
  }, [look, review, subject, onDone]);

  const renders: { render: ReviewRender; slots: LayoutReviewView['sample']; surface?: 'dark' }[] = [
    { render: 'sample', slots: review.sample },
    ...(review.surface === 'either'
      ? [{ render: 'dark' as const, slots: review.sample, surface: 'dark' as const }]
      : []),
    { render: 'maximum', slots: review.maximum },
  ];
  return (
    <div ref={root}>
      {renders.map(({ render, slots, surface }) => (
        <div
          key={render}
          data-testid={`layout-render-${render}`}
          data-render={render}
          className="overflow-hidden"
          style={{ width: 1920, height: 1080 }}
        >
          <SlideRenderer
            slide={reviewSlide({ name: review.name, steps: review.steps, slots, surface })}
            deck={reviewDeck(look)}
            total={1}
            step={Number.MAX_SAFE_INTEGER}
            still
          />
        </div>
      ))}
    </div>
  );
}

// /render/layout#token=…&template=…&version=0 (SW-2074): a custom layout drawn and measured as its review page does it,
// for the server's own browser (check_layout). The template's draft and the layout come in through the file input, so
// nothing of a layout that was never uploaded is stored. data-settled="true" is set when the measuring is over:
// data-result then holds what it found, or data-error says why it failed. Outside the sign-in gate; the token comes only
// from the fragment and is removed from the address bar at once.
export function LayoutRenderPage() {
  const hash = useLocation().hash;
  const [params] = useState(() => new URLSearchParams(hash.slice(1)));
  const token = params.get('token');
  const template = params.get('template') ?? '';
  const version = Number(params.get('version') ?? 0);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>(() =>
    token ? { phase: 'waiting' } : { phase: 'failed', error: TOKEN_MISSING },
  );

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
    load(token, template, version, file).then(
      (next) => live && setState(next),
      () => live && setState({ phase: 'failed', error: 'The layout could not be loaded' }),
    );
    return () => {
      live = false;
    };
  }, [token, template, version, file]);

  const error = state.phase === 'failed' ? state.error : undefined;
  return (
    <div
      data-testid="layout-render-page"
      data-settled={state.phase === 'done' || state.phase === 'failed' ? 'true' : undefined}
      data-result={state.phase === 'done' ? state.result : undefined}
      data-error={error}
    >
      <label className="block p-2">
        layout.json
        <input
          type="file"
          accept=".json,application/json"
          data-testid="layout-file"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      {error !== undefined && <p className="m-0 p-16 text-5xl">{error}</p>}
      {(state.phase === 'drawing' || state.phase === 'done') && (
        <Renders subject={state.subject} onDone={setState} />
      )}
    </div>
  );
}

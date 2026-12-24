import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { focusSlide } from './focus';
import { SlideDialog } from './SlideDialog';
import { SlideTile } from './SlideTile';
import { PREVIEW_TEST_IDS } from './testIds';
import type { PreviewView } from './types';
import { usePreview } from './usePreview';

const PILL = 'rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap';
const GREY = `${PILL} bg-panel-2 text-ink-muted`;

const slidesOf = (count: number) => (count === 1 ? '1 slide' : `${count} slides`);

// /previews/:id: a page preview, for the person who made it.
export function PreviewPage() {
  const { id = '' } = useParams();
  // Another preview starts from nothing.
  return <Preview key={id} id={id} />;
}

function Preview({ id }: { id: string }) {
  const load = usePreview(id);
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<number | null>(null);

  // After the large view closes, focus goes back to the slide it was opened from, or the nearest one left.
  useEffect(() => {
    if (open !== null || cameFrom.current === null || root.current === null) return;
    focusSlide(root.current, cameFrom.current);
    cameFrom.current = null;
  }, [open]);

  // A preview that goes while it is being looked at takes the focused slide with it: the heading that says so gets the
  // focus. A preview that was never here leaves the focus alone, and so does focus the 404 didn't remove, such as on the
  // app's header. This runs once the old content has gone, so removed focus is on the body by now.
  const goneHeading = useRef<HTMLHeadingElement>(null);
  const wasShown = useRef(false);
  useEffect(() => {
    if (load.kind === 'open' && load.view !== null) wasShown.current = true;
    if (load.kind !== 'gone' || !wasShown.current) return;
    if (document.activeElement === null || document.activeElement === document.body) {
      goneHeading.current?.focus();
    }
  }, [load]);

  if (load.kind === 'gone') {
    return (
      <div data-testid={PREVIEW_TEST_IDS.page}>
        <div
          data-testid={PREVIEW_TEST_IDS.gone}
          className="grid justify-items-center gap-3 py-10 text-center"
        >
          <h1 ref={goneHeading} tabIndex={-1} className="text-lg font-bold tracking-tight">
            This preview isn&apos;t here
          </h1>
          <p className="max-w-md text-meta text-ink-muted">
            Previews are deleted after a day, and only the person who made one can open it. Ask your
            agent to preview the page again.
          </p>
          <Link to="/playbooks/pages" className="btn-ghost">
            Go to Pages
          </Link>
        </div>
      </div>
    );
  }

  const { view, failed } = load;
  const shown = view?.slides.find((slide) => slide.number === open);
  // A new drawing can have fewer slides than the one that is open.
  if (view !== null && open !== null && shown === undefined) setOpen(null);

  return (
    <div
      ref={root}
      data-testid={PREVIEW_TEST_IDS.page}
      aria-busy={view === null}
      className="grid grid-cols-[minmax(0,1fr)] gap-4"
    >
      {view !== null && <Header view={view} />}
      {failed && (
        <p role="alert" data-testid={PREVIEW_TEST_IDS.refreshFailed} className="text-meta text-bad">
          Couldn&apos;t refresh. Trying again.
        </p>
      )}
      {view === null && !failed && <p>Loading…</p>}
      {view !== null && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2">
          {view.slides.map((slide) => (
            <SlideTile
              key={slide.number}
              slide={slide}
              preview={view.state}
              onOpen={(number) => {
                cameFrom.current = number;
                setOpen(number);
              }}
            />
          ))}
        </div>
      )}
      {view !== null && shown !== undefined && (
        <SlideDialog
          slide={shown}
          slides={view.slides}
          preview={view.state}
          onShow={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

// The page's name, what kind of thing this is, and one line on where the drawing stands.
function Header({ view }: { view: PreviewView }) {
  const drawing = view.state === 'drawing';
  const notDrawn = drawing ? 0 : view.slides.filter((slide) => slide.state !== 'drawn').length;

  return (
    <div className="grid gap-1.5">
      <header className="flex flex-wrap items-center gap-3">
        {/* Focusable from code: where focus goes when no slide is left to take it. */}
        <h1
          tabIndex={-1}
          className="min-w-0 text-lg font-bold tracking-tight wrap-anywhere text-ink"
        >
          {view.pageName}
        </h1>
        <span className={GREY}>Preview</span>
        {notDrawn > 0 ? (
          <span className={`${PILL} bg-bad-soft text-bad`}>{slidesOf(notDrawn)} not drawn</span>
        ) : (
          <>
            {!drawing && (
              <span className={`${GREY} max-sm:hidden`}>{slidesOf(view.slides.length)}</span>
            )}
            <span className={`${PILL} bg-accent-soft text-accent-dark`}>Only you</span>
          </>
        )}
        {view.pageId !== null && (
          <Link
            to={`/playbooks/pages/${encodeURIComponent(view.pageId)}`}
            data-testid={PREVIEW_TEST_IDS.openPage}
            className="btn-ghost ml-auto"
          >
            Open the page
          </Link>
        )}
      </header>
      <p
        role="status"
        data-testid={PREVIEW_TEST_IDS.summary}
        className="text-meta wrap-anywhere text-ink-muted"
      >
        {summaryOf(view)}
      </p>
    </div>
  );
}

function summaryOf(view: PreviewView): string {
  if (view.state === 'drawing') {
    // Between two slides none is being drawn: the next one waiting is the one in hand.
    const current =
      view.slides.find((slide) => slide.state === 'drawing') ??
      view.slides.find((slide) => slide.state === 'waiting');
    const which = current?.number ?? view.slides.length;
    return `Drawing slide ${which} of ${view.slides.length}. This page fills in by itself.`;
  }
  if (view.state === 'stopped') {
    return 'Not all slides were drawn. Ask your agent to preview the page again.';
  }
  if (view.slides.some((slide) => slide.state === 'refused' || slide.state === 'failed')) {
    return 'Your agent has been told what to fix.';
  }
  const template = view.template === null ? '' : `Template: ${view.template}. `;
  return `${template}Deleted ${view.deleted}, or at the next preview of this page.`;
}

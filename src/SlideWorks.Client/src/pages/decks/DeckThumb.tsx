import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { api } from '../../api/client';
import type { DeckCoverView } from '../../api/types';
import { deepDivesOf } from '../../look/deepDivesOf';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { useFitWidth } from '../deck/useFitWidth';
import { OPTIONAL_CELL } from './LedgerHead';

const SLIDE_WIDTH = 1920;

// One read per row of one library answer: a search that hides a row and shows it again asks nothing new.
const covers = new WeakMap<object, Promise<DeckCoverView>>();

function coverOf(row: { id: string; slide?: number }) {
  let cover = covers.get(row);
  if (cover === undefined) {
    const at = row.slide === undefined ? '' : `?slide=${row.slide}`;
    cover = api.get<DeckCoverView>(`/api/decks/${encodeURIComponent(row.id)}/cover${at}`);
    covers.set(row, cover);
    // A read that failed is asked again the next time the row is drawn.
    cover.catch(() => covers.delete(row));
  }
  return cover;
}

type Cover = { kind: 'loading' } | { kind: 'loaded'; view: DeckCoverView } | { kind: 'failed' };

// A library row's picture of the deck's first slide, or the phone remote card's picture of the talk's current one. The slide is read when the row nears the screen and drawn only
// while it is near, so a long library never draws dozens of live slides at once. A narrow laptop screen has no room
// for it: there it is hidden, and so never read.
export function DeckThumb({
  row,
  sizeClassName = `w-20 ${OPTIONAL_CELL}`,
}: {
  row: { id: string; slideCount: number; slide?: number };
  // The width, and where the picture is left out: a library row's unless said.
  sizeClassName?: string;
}) {
  return row.slideCount === 0 ? (
    <NoSlides sizeClassName={sizeClassName} />
  ) : (
    <CoverThumb row={row} sizeClassName={sizeClassName} />
  );
}

function CoverThumb({
  row,
  sizeClassName,
}: {
  row: { id: string; slide?: number };
  sizeClassName: string;
}) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  const near = useNearScreen(ref);
  const [seen, setSeen] = useState(false);
  const [cover, setCover] = useState<Cover>({ kind: 'loading' });
  if (near && !seen) setSeen(true);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    coverOf(row).then(
      (view) => active && setCover({ kind: 'loaded', view }),
      () => active && setCover({ kind: 'failed' }),
    );
    return () => {
      active = false;
    };
  }, [seen, row]);

  if (cover.kind === 'loaded' && cover.view.slide === null)
    return <NoSlides sizeClassName={sizeClassName} />;
  return (
    <Frame
      sizeClassName={sizeClassName}
      boxRef={ref}
      state={cover.kind}
      className={cover.kind === 'loading' ? 'animate-pulse border-edge bg-panel-2' : 'border-edge'}
    >
      {cover.kind === 'loading' && <span className="sr-only">Loading preview</span>}
      {cover.kind === 'failed' && <span>No preview</span>}
      {cover.kind === 'loaded' && cover.view.slide !== null && near && scale > 0 && (
        // A picture of the slide: hidden from assistive tech, and inert so nothing in it takes focus.
        <div
          aria-hidden
          inert
          className="pointer-events-none absolute top-0 left-0 origin-top-left text-left"
          style={{ transform: `scale(${scale})` }}
        >
          <SlideRenderer
            slide={cover.view.slide}
            deck={{
              title: cover.view.title,
              author: cover.view.author,
              parts: cover.view.parts,
              look: cover.view.look,
              deepDives: deepDivesOf([cover.view.slide, ...cover.view.deepDives]),
              interactive: false,
            }}
            total={cover.view.total}
            step={cover.view.slide.steps}
            still
          />
        </div>
      )}
    </Frame>
  );
}

export function useNearScreen(ref: RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (ref.current === null) return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.at(-1)?.isIntersecting === true),
      { rootMargin: '200px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return near;
}

function NoSlides({ sizeClassName }: { sizeClassName: string }) {
  return (
    <Frame sizeClassName={sizeClassName} state="empty" className="border-dashed border-edge-strong">
      <span>No slides</span>
    </Frame>
  );
}

function Frame({
  boxRef,
  state,
  className,
  sizeClassName,
  children,
}: {
  sizeClassName: string;
  boxRef?: RefObject<HTMLDivElement | null>;
  state: Cover['kind'] | 'empty';
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={boxRef}
      data-testid="deck-cover"
      data-state={state}
      className={`${sizeClassName} relative grid aspect-video shrink-0 place-items-center overflow-hidden rounded-md border text-center text-[10px] text-ink-muted ${className}`}
    >
      {children}
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { DeckPageSlide, SlideFinding } from '../../api/types';
import { NotesText } from '../../presentation/NotesText';
import { SlideChecksList } from './SlideChecksList';

// The open slide's details under the large slide: its speaker notes (only ever shown here, never to viewers), then its
// checks, layout, steps and the link that opens the player at it. children follow them (the slide's Q&A switches).
// feedback (SW-2070 D1) renders under the speaker notes, hidden when canComment is false.
export function SlideDetails({
  slide,
  findings,
  unchecked,
  canComment,
  feedback,
  children,
}: {
  slide: DeckPageSlide;
  findings: SlideFinding[];
  // Measuring this slide threw.
  unchecked?: boolean;
  // IDeckAccess.CanCommentAsync (SW-2070 D1): the feedback panel shows only while this is true.
  canComment: boolean;
  feedback?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 text-meta wrap-anywhere sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section className="panel grid grid-cols-1 gap-3 p-4">
        <h4 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
          Speaker notes
        </h4>
        {slide.notes === null ? (
          <p data-testid="selected-notes" className="text-ink-faint">
            No speaker notes.
          </p>
        ) : (
          <div
            data-testid="selected-notes"
            className="grid gap-1.5 rounded-md border border-warn/25 bg-warn-soft px-3 py-2 text-ink"
          >
            <NotesText text={slide.notes} />
          </div>
        )}
      </section>
      <section className="panel grid grid-cols-1 gap-3 p-4">
        <SlideChecksList slide={slide.number} findings={findings} unchecked={unchecked} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-ink-muted">Layout</dt>
          <dd data-testid="selected-layout" className="font-mono text-ink">
            {slide.layout}
          </dd>
          <dt className="text-ink-muted">Steps</dt>
          <dd data-testid="selected-steps" className="text-ink">
            {slide.steps}
          </dd>
          <dt className="text-ink-muted">Link</dt>
          <dd className="min-w-0 truncate">
            <Link data-testid="selected-link" to={slide.link} className="font-mono text-accent">
              {slide.link}
            </Link>
          </dd>
        </dl>
        {children}
      </section>
      {canComment && feedback}
    </div>
  );
}

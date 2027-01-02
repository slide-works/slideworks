import type { KeyboardEvent, ReactNode } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DeckPageSlide, SlideFinding } from '../../api/types';
import { SlideFiles } from '../../deckFiles/SlideFiles';
import { NotesText } from '../../presentation/NotesText';
import { SlideChecksList } from './SlideChecksList';

type Tab = 'notes' | 'feedback';

// The open slide's details under the large slide: its speaker notes (only ever shown here, never to viewers), then its
// checks, layout, steps and the link that opens the player at it. children follow them (the slide's Q&A switches).
// When canComment is true, speaker notes and feedback share the left column behind a Notes/Feedback tab bar (SW-2184
// D1 variant C). When canComment is false, notes render directly with no tab bar.
export function SlideDetails({
  slide,
  findings,
  unchecked,
  canComment,
  openFeedbackCount,
  feedback,
  children,
}: {
  slide: DeckPageSlide;
  findings: SlideFinding[];
  // Measuring this slide threw.
  unchecked?: boolean;
  // IDeckAccess.CanCommentAsync (SW-2070 D1): the tab bar shows only while this is true.
  canComment: boolean;
  // Count of open (not resolved, not rejected) feedback threads on this slide for the Feedback tab badge.
  openFeedbackCount?: number;
  feedback?: ReactNode;
  children?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>('notes');

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: Tab) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let next: Tab | null = null;
    if (event.key === 'ArrowRight') next = current === 'notes' ? 'feedback' : 'notes';
    if (event.key === 'ArrowLeft') next = current === 'feedback' ? 'notes' : 'feedback';
    if (next === null) return;
    event.preventDefault();
    setTab(next);
    document.querySelector<HTMLButtonElement>(`[data-testid="slide-details-tab-${next}"]`)?.focus();
  }

  const tabClass = (t: Tab) =>
    `px-4 py-2.5 text-meta font-medium ${
      tab === t
        ? 'border-b-2 border-accent font-semibold text-ink'
        : 'text-ink-muted hover:text-ink'
    }`;

  // The slide's files sit under its notes, in both forms.
  const notesContent = (
    <div className="grid grid-cols-1 gap-3">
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
      <SlideFiles key={slide.number} slideId={slide.id} />
    </div>
  );

  return (
    <div className="grid grid-cols-1 items-start gap-4 text-meta wrap-anywhere sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      {canComment ? (
        <div className="panel grid grid-cols-1">
          <div role="tablist" aria-label="Slide details" className="flex border-b border-edge">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'notes'}
              tabIndex={tab === 'notes' ? 0 : -1}
              data-testid="slide-details-tab-notes"
              className={tabClass('notes')}
              onClick={() => setTab('notes')}
              onKeyDown={(e) => onTabKeyDown(e, 'notes')}
            >
              Notes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'feedback'}
              tabIndex={tab === 'feedback' ? 0 : -1}
              data-testid="slide-details-tab-feedback"
              className={tabClass('feedback')}
              onClick={() => setTab('feedback')}
              onKeyDown={(e) => onTabKeyDown(e, 'feedback')}
            >
              Feedback
              {openFeedbackCount != null && openFeedbackCount > 0 && (
                <span
                  data-testid="slide-details-feedback-count"
                  className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white"
                >
                  {openFeedbackCount}
                </span>
              )}
            </button>
          </div>
          <div className="p-4">{tab === 'notes' ? notesContent : feedback}</div>
        </div>
      ) : (
        <section className="panel grid grid-cols-1 gap-3 p-4">
          <h4 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
            Speaker notes
          </h4>
          {notesContent}
        </section>
      )}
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
    </div>
  );
}

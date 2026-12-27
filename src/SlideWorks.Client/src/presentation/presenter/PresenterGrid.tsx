import type { ReactNode } from 'react';
import { useOpenResponsePanel } from '../../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../../polls/presenter/usePollControl';
import { presenterGridClasses, type PresenterTablet } from './presenterLayout';

// The window's parts in their places: the slide now, what is next, the open panels (a poll, a word cloud or open
// answers, the questions) and the notes. presenterLayout.ts says where each goes.
export function PresenterGrid({
  tablet,
  deckId,
  questionsOpen,
  now,
  next,
  panels,
  notes,
  children,
}: {
  tablet: PresenterTablet;
  deckId: string;
  questionsOpen: boolean;
  now: ReactNode;
  next: ReactNode;
  panels: ReactNode;
  notes: ReactNode;
  children: ReactNode;
}) {
  const poll = usePollControl(deckId);
  const open = useOpenResponsePanel(deckId);
  // A tablet's panels need their place for a failed read's message too: nothing else there has room for it.
  const panelOpen =
    questionsOpen ||
    poll.control !== null ||
    open.control !== null ||
    (tablet !== null && (poll.error !== null || open.error !== null));
  const classes = presenterGridClasses(tablet, { notes: Boolean(notes), panel: panelOpen });
  // Every part keeps one parent and only changes its place: drawn anew, the notes would scroll back to the top.
  return (
    <div className={classes.box}>
      <div className={classes.grid}>
        <div className={classes.now}>{now}</div>
        <div className={classes.side}>
          <div className={classes.next} data-next={classes.nextRow ? 'row' : undefined}>
            {next}
          </div>
          <div className={classes.panels}>{panels}</div>
        </div>
        {notes && <div className={classes.notes}>{notes}</div>}
        {children}
      </div>
    </div>
  );
}

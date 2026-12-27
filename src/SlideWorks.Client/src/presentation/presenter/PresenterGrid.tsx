import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useOpenResponsePanel } from '../../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../../polls/presenter/usePollControl';
import { QA_PANEL_TEST_IDS } from '../../qa/testIds';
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
  const panelsBox = useRef<HTMLDivElement>(null);
  useShowOpenedQuestions(panelsBox, questionsOpen, tablet !== null);
  // Every part keeps one parent and only changes its place: drawn anew, the notes would scroll back to the top.
  return (
    <div className={classes.box}>
      <div className={classes.grid}>
        <div className={classes.now}>{now}</div>
        <div className={classes.side}>
          <div className={classes.next} data-next={classes.nextRow ? 'row' : undefined}>
            {next}
          </div>
          <div ref={panelsBox} className={classes.panels}>
            {panels}
          </div>
        </div>
        {notes && <div className={classes.notes}>{notes}</div>}
        {children}
      </div>
    </div>
  );
}

// On a tablet the panels share one low box, and the questions open below an open poll or the answers, out of sight. When
// the presenter opens them, the box scrolls their heading to its top. Only the box scrolls (scrollIntoView would move
// what is around it too), and nothing else that happens to the questions or the screen moves it.
function useShowOpenedQuestions(
  box: RefObject<HTMLDivElement | null>,
  open: boolean,
  tablet: boolean,
) {
  const wasOpen = useRef(open);
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    const panels = box.current;
    if (!opened || !tablet || panels === null) return;
    const questions = panels.querySelector(`[data-testid="${QA_PANEL_TEST_IDS.panel}"]`);
    if (questions === null) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panels.scrollBy({
      top: questions.getBoundingClientRect().top - panels.getBoundingClientRect().top,
      behavior: still ? 'instant' : 'smooth',
    });
  }, [box, open, tablet]);
}

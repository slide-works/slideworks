import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { useOpenResponsePanel } from '../../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../../polls/presenter/usePollControl';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QA_PANEL_TEST_IDS } from '../../qa/testIds';
import { QUIZ_PANEL_TEST_IDS } from '../../quiz/presenter/testIds';
import { PANEL_OPEN, presenterGridClasses, type PresenterTablet } from './presenterLayout';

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
  // The open poll or answers on the slide, whose panel is the first in the box.
  const running =
    poll.control?.phase === 'open'
      ? poll.control.quiz === undefined
        ? { name: 'Poll open', testId: POLL_PANEL_TEST_IDS.panel }
        : { name: 'Quiz open', testId: QUIZ_PANEL_TEST_IDS.panel }
      : open.control?.phase === 'open'
        ? { name: 'Answers open', testId: OPEN_PRESENTER_IDS.panel }
        : null;
  const scrolledPast = useScrolledPast(
    panelsBox,
    tablet === null ? null : (running?.testId ?? null),
  );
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
            {/* A way back to the open round. It takes no height, so nothing moves when it comes or goes. */}
            {running !== null && scrolledPast && (
              <div className={PANEL_OPEN.row}>
                <button
                  type="button"
                  data-testid="presenter-panel-open"
                  className={PANEL_OPEN.button}
                  onClick={(event) => {
                    const box = panelsBox.current!;
                    const panel = box.querySelector<HTMLElement>(
                      `[data-testid="${running.testId}"]`,
                    )!;
                    // The button goes: focus it had is left on the panel, not on the page.
                    if (document.activeElement === event.currentTarget)
                      panel.focus({ preventScroll: true });
                    scrollToTop(box, panel);
                  }}
                >
                  {running.name} <span aria-hidden="true">↑</span>
                </button>
              </div>
            )}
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
    if (questions !== null) scrollToTop(panels, questions);
  }, [box, open, tablet]);
}

// Scrolls the box, and only the box, until the part is at its top.
function scrollToTop(box: HTMLElement, part: Element) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollBy({
    top: part.getBoundingClientRect().top - box.getBoundingClientRect().top,
    behavior: still ? 'instant' : 'smooth',
  });
}

// Whether the panel is wholly above the box's top edge. testId is null when there is no panel to watch.
function useScrolledPast(box: RefObject<HTMLDivElement | null>, testId: string | null) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const panels = box.current;
    if (testId === null || panels === null) return;
    const look = () => {
      const panel = panels.querySelector(`[data-testid="${testId}"]`);
      setPast(
        panel !== null &&
          panel.getBoundingClientRect().bottom <= panels.getBoundingClientRect().top + 0.5,
      );
    };
    // The box scrolls, changes size (reported once at the start too), or what is in it changes.
    panels.addEventListener('scroll', look);
    const resized = new ResizeObserver(look);
    resized.observe(panels);
    const changed = new MutationObserver(look);
    changed.observe(panels, { childList: true, subtree: true });
    return () => {
      panels.removeEventListener('scroll', look);
      resized.disconnect();
      changed.disconnect();
    };
  }, [box, testId]);
  return testId !== null && past;
}

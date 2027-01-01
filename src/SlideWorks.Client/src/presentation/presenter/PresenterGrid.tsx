import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { useOpenResponsePanel } from '../../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../../polls/presenter/usePollControl';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QA_PANEL_TEST_IDS } from '../../qa/testIds';
import { QUIZ_PANEL_TEST_IDS } from '../../quiz/presenter/testIds';
import { useQuickOpen } from '../../quickPolls/useQuickPoll';
import { QUICK_POLL_TEST_IDS } from '../../quickPolls/testIds';
import { PANEL_OPEN, presenterGridClasses, type PresenterTablet } from './presenterLayout';

// The window's parts in their places: the slide now, what is next, the open panels (a poll, a word cloud or open
// answers, the questions) and the notes. presenterLayout.ts says where each goes.
export function PresenterGrid({
  tablet,
  deckId,
  questionsOpen,
  countdown,
  wheel = false,
  now,
  next,
  panels,
  notes,
  children,
}: {
  tablet: PresenterTablet;
  deckId: string;
  questionsOpen: boolean;
  // Given while the countdown's panel is among the panels (SW-614): running, and the panel's test id.
  countdown?: { running: boolean; testId: string } | null;
  // True while the wheel's panel is among the panels (SW-623).
  wheel?: boolean;
  now: ReactNode;
  next: ReactNode;
  panels: ReactNode;
  notes: ReactNode;
  children: ReactNode;
}) {
  const poll = usePollControl(deckId);
  const open = useOpenResponsePanel(deckId);
  const quickOpen = useQuickOpen();
  // A tablet's panels need their place for a failed read's message too: nothing else there has room for it.
  const panelOpen =
    questionsOpen ||
    poll.control !== null ||
    open.control !== null ||
    quickOpen !== null ||
    Boolean(countdown) ||
    wheel ||
    (tablet !== null && (poll.error !== null || open.error !== null));
  const classes = presenterGridClasses(tablet, { notes: Boolean(notes), panel: panelOpen });
  const panelsBox = useRef<HTMLDivElement>(null);
  useShowOpenedQuestions(panelsBox, questionsOpen, tablet !== null);
  // The open poll or answers on the slide, whose panel is the first in the box; else a running countdown.
  const running =
    quickOpen?.phase === 'open'
      ? { name: 'Quick poll open', testId: QUICK_POLL_TEST_IDS.panel }
      : poll.control?.phase === 'open'
        ? poll.control.quick !== undefined
          ? { name: 'Quick poll open', testId: QUICK_POLL_TEST_IDS.panel }
          : poll.control.quiz === undefined
            ? { name: 'Poll open', testId: POLL_PANEL_TEST_IDS.panel }
            : { name: 'Quiz open', testId: QUIZ_PANEL_TEST_IDS.panel }
        : open.control?.phase === 'open'
          ? { name: 'Answers open', testId: OPEN_PRESENTER_IDS.panel }
          : countdown?.running
            ? { name: 'Countdown running', testId: countdown.testId }
            : null;
  const scrolledPast = usePanelsWatch(panelsBox, tablet !== null, running?.testId ?? null);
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

// Watches a tablet's box of panels. It keeps the question being read in place when what is above it goes or comes
// (Safari has no scroll anchoring), and says whether the panel testId names is wholly above the box's top edge.
function usePanelsWatch(
  box: RefObject<HTMLDivElement | null>,
  tablet: boolean,
  testId: string | null,
) {
  const [past, setPast] = useState(false);
  // Read by the watcher, which must live on when the panel goes: that is when the question has to be held.
  const watched = useRef(testId);
  const lookAgain = useRef(() => {});
  useEffect(() => {
    const panels = box.current;
    if (!tablet || panels === null) return;
    let place: Place | null = null;
    // A finger is scrolling the box, or the box still runs on after it.
    let scrolling = false;
    let still: number | undefined;
    const lookForPanel = () => {
      const panel =
        watched.current === null
          ? null
          : panels.querySelector(`[data-testid="${watched.current}"]`);
      setPast(
        panel !== null &&
          panel.getBoundingClientRect().bottom <= panels.getBoundingClientRect().top + 0.5,
      );
    };
    const look = () => {
      place = placeIn(panels);
      lookForPanel();
    };
    const changed = () => {
      if (!scrolling && place !== null) holdPlace(panels, place);
      look();
    };
    const stopsSoon = () => {
      clearTimeout(still);
      still = window.setTimeout(() => {
        still = undefined;
        scrolling = false;
      }, 150);
    };
    const scrolled = () => {
      if (still !== undefined) stopsSoon();
      look();
    };
    const touched = () => {
      clearTimeout(still);
      still = undefined;
      scrolling = false;
    };
    const dragged = () => {
      scrolling = true;
    };
    const lifted = () => {
      if (scrolling) stopsSoon();
    };
    const listeners = {
      scroll: scrolled,
      touchstart: touched,
      touchmove: dragged,
      touchend: lifted,
      touchcancel: lifted,
    };
    for (const [type, listener] of Object.entries(listeners))
      panels.addEventListener(type, listener, { passive: true });
    // The box changes size (reported once at the start too), or what is in it changes. An absent panel stays in the
    // page and only its class says so.
    const resized = new ResizeObserver(changed);
    resized.observe(panels);
    const mutated = new MutationObserver(changed);
    mutated.observe(panels, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ['class'],
    });
    lookAgain.current = lookForPanel;
    return () => {
      for (const [type, listener] of Object.entries(listeners))
        panels.removeEventListener(type, listener);
      clearTimeout(still);
      resized.disconnect();
      mutated.disconnect();
      lookAgain.current = () => {};
    };
  }, [box, tablet]);
  // Only for the panel: this can run before the watcher has seen the change, so the place must not be read anew.
  useEffect(() => {
    watched.current = testId;
    lookAgain.current();
  }, [testId]);
  return testId !== null && past;
}

// The question rows from the first one in view down, each with how far below the box's top it is.
type Place = { list: string; rows: { id: string | undefined; top: number; inView: boolean }[] };

// How far below the box's top the questions' panel may rest and still count as at it: a finger rarely stops on the line.
const NEAR_TOP = 24;

const questionRows = (box: HTMLElement) => [
  ...box.querySelectorAll<HTMLElement>(`[data-testid="${QA_PANEL_TEST_IDS.rows}"] > li`),
];

// Which list the rows are: the tab and the sort the presenter chose.
function listShown(box: HTMLElement) {
  const tab = box.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  const sort = box.querySelector(`[data-testid="${QA_PANEL_TEST_IDS.sort}"]`);
  return `${tab?.dataset.testid} ${sort?.getAttribute('aria-label')}`;
}

// Null at the top of the box, where whatever arrives above must show, and until the questions' panel is at the top:
// above it the presenter is reading another panel, which must not move for what arrives in it.
function placeIn(box: HTMLElement): Place | null {
  if (box.scrollTop <= 0) return null;
  const { top, bottom } = box.getBoundingClientRect();
  const questions = box.querySelector(`[data-testid="${QA_PANEL_TEST_IDS.panel}"]`);
  if (questions !== null && questions.getBoundingClientRect().top > top + NEAR_TOP) return null;
  const rows = questionRows(box);
  const first = rows.findIndex((row) => {
    const at = row.getBoundingClientRect();
    return at.bottom > top && at.top < bottom;
  });
  if (first < 0) return null;
  return {
    list: listShown(box),
    rows: rows.slice(first).map((row) => {
      const at = row.getBoundingClientRect();
      return { id: row.dataset.testid, top: at.top - top, inView: at.top < bottom };
    }),
  };
}

// Scrolls by the smallest distance one of the rows that were in view has moved, so that a row that votes sent elsewhere
// in the list isn't followed. The rows below the box count only when none of those is left. A tab or sort the presenter
// changed is left as it falls.
function holdPlace(box: HTMLElement, place: Place) {
  if (place.list !== listShown(box)) return;
  const rows = questionRows(box);
  const { top } = box.getBoundingClientRect();
  const there = place.rows.flatMap((kept) => {
    const row = rows.find((it) => it.dataset.testid === kept.id);
    if (row === undefined) return [];
    return [{ move: row.getBoundingClientRect().top - top - kept.top, inView: kept.inView }];
  });
  const seen = there.filter((row) => row.inView);
  const moves = (seen.length > 0 ? seen : there).map((row) => row.move);
  if (moves.length === 0) return;
  const moved = moves.reduce((least, move) => (Math.abs(move) < Math.abs(least) ? move : least));
  if (Math.abs(moved) >= 0.5) box.scrollTop += moved;
}

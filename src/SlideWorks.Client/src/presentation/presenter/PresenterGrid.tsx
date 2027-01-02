import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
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
// answers, the questions), the files to hand out and the notes. presenterLayout.ts says where each goes.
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
  handOut,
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
  // The hand-out card (SW-569 C9), above the notes. It stays mounted with nothing to show, and with the notes hidden
  // it has the notes' place while it shows something. With a mouse it takes no height from the page: it scrolls in
  // what the window has left, and leaves the notes half of it.
  handOut: ReactNode;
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
  const [handOutSlot, handOutShown] = useCardShown();
  const notesPlace = Boolean(notes) || handOutShown;
  const classes = presenterGridClasses(tablet, { notes: notesPlace, panel: panelOpen });
  const mouseCard = tablet === null && handOutShown;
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
  const outOfSight = usePanelsWatch(panelsBox, tablet !== null, running?.testId ?? null);
  // Below the box only the countdown is led to, and only under the wheel's panel, which alone is tall enough to push it
  // there (SW-623).
  const below = outOfSight === 'below' && wheel && running?.testId === countdown?.testId;
  const back = outOfSight === 'above' || below ? running : null;
  const wayBack = back !== null && (
    <div className={below ? PANEL_OPEN.rowBelow : PANEL_OPEN.row}>
      <button
        type="button"
        data-testid="presenter-panel-open"
        className={below ? PANEL_OPEN.buttonBelow : PANEL_OPEN.button}
        onClick={(event) => {
          const box = panelsBox.current!;
          const panel = box.querySelector<HTMLElement>(`[data-testid="${back.testId}"]`)!;
          // The button goes: focus it had is left on the panel, not on the page.
          if (document.activeElement === event.currentTarget) panel.focus({ preventScroll: true });
          scrollToTop(box, panel);
        }}
      >
        {back.name} <span aria-hidden="true">{below ? '↓' : '↑'}</span>
      </button>
    </div>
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
            {/* A way to the open round. It takes no height, so nothing moves when it comes or goes. */}
            {!below && wayBack}
            {panels}
            {below && wayBack}
          </div>
        </div>
        {/* With nothing to show it is out of sight and still there for a screen reader: a late answer is said here. */}
        <div
          className={
            notesPlace ? `${classes.notes} ${mouseCard ? MOUSE_CARD_CELL : ''}` : 'sr-only'
          }
          data-hand-out={mouseCard || undefined}
        >
          {/* Over the notes, at most half of their place. Without them, all of it. */}
          <div
            ref={handOutSlot}
            // 1rem is half of the notes' heading and the gap under it, so that their text keeps half its height.
            className={`overflow-y-auto empty:hidden [scrollbar-color:#4a5670_transparent] [scrollbar-width:thin] ${notes ? `max-h-1/2 shrink-0 ${mouseCard ? 'lg:max-h-[calc(50%-1rem)]' : ''}` : 'min-h-0'}`}
          >
            {handOut}
          </div>
          {notes}
        </div>
        {children}
      </div>
    </div>
  );
}

// The notes' cell with a card in it, in the mouse window's two columns: it gets the height that is left and asks for
// none of its own, down to the lowest the notes go without a card (their heading and 9rem of text).
const MOUSE_CARD_CELL = 'lg:min-h-44 lg:[contain:size]';

// Whether the hand-out card is drawn in the box the ref goes on. Read from the page: only the card knows what it has
// left after what was handed out on this screen.
function useCardShown() {
  const slot = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    const box = slot.current!;
    const look = () => setShown(box.querySelector(':scope > .hand-out-card') !== null);
    look();
    const watcher = new MutationObserver(look);
    watcher.observe(box, { childList: true });
    return () => watcher.disconnect();
  }, []);
  return [slot, shown] as const;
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
// (Safari has no scroll anchoring), and says whether the panel testId names is wholly above the box's top edge or
// wholly below its bottom edge.
function usePanelsWatch(
  box: RefObject<HTMLDivElement | null>,
  tablet: boolean,
  testId: string | null,
) {
  const [outside, setOutside] = useState<'above' | 'below' | null>(null);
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
      if (panel === null) return setOutside(null);
      const at = panel.getBoundingClientRect();
      const { top, bottom } = panels.getBoundingClientRect();
      setOutside(at.bottom <= top + 0.5 ? 'above' : at.top >= bottom - 0.5 ? 'below' : null);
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
  return testId === null ? null : outside;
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

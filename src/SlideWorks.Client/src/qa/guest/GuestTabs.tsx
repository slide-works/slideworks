import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { FilesPanel } from '../../deckFiles/guest/FilesPanel';
import { GUEST_FILE_TEST_IDS } from '../../deckFiles/guest/testIds';
import { filesLabel, filesTabLabel, newFile } from '../../deckFiles/guest/texts';
import type { AudienceFile } from '../../guest/audienceEvents';
import { useT } from '../../i18n/useT';
import { openDotLabel, switchedToSlide } from '../../questions/guest/texts';
import { quizOpenLabel, switchedToQuiz } from '../../quiz/guest/texts';
import type { PollActivity } from '../../polls/types';
import styles from '../../guest/GuestTwoPanes.module.css';
import { useGuestLayout } from '../../guest/layout/useGuestLayout';
import { QA_TABS_TEST_IDS } from '../testIds';
import type { QaRoom } from '../types';
import { AskBar } from './AskBar';
import { AskSheet } from './AskSheet';
import { OpenQuestionsContext } from './OpenQuestionsContext';
import { AskSheetContext, type AskSheet as AskSheetValue } from './AskSheetContext';
import { QuestionList } from './QuestionList';
import { QuestionOpenedContext } from './QuestionOpenedContext';
import { ReactionRow } from './ReactionRow';
import { useQuestions } from './useQuestions';

export type GuestTab = 'slide' | 'questions' | 'files';

export type GuestTabsProps = {
  // The tab showing, held by GuestQa so the questions provider knows when Questions is showing.
  tab: GuestTab;
  onTab(tab: GuestTab): void;
  // The audience state's activity: a poll opening while Questions is showing switches to Slide (D7).
  activity: PollActivity | null;
  // The audience state's room: no Questions tab when it is null or its questions are off.
  room: QaRoom | null;
  code: string;
  // The room's files, and null until the phone has joined (useSeatedFiles): a Files tab while there is one.
  files: AudienceFile[] | null;
  presenter: string;
  // The Slide tab: SW-5's slide, progress and activity card.
  children: ReactNode;
};

const TAB_CLASS =
  'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-semibold text-white transition-colors aria-selected:bg-white aria-selected:text-(--sw-night) focus-visible:outline-2 focus-visible:outline-(--sw-accent-glow) motion-reduce:duration-0';

const BADGE =
  'rounded-full bg-(--sw-accent) px-1.5 py-[3px] text-[10.5px] leading-none font-bold text-white tabular-nums';

// The open poll in the audience state's activity, as one value per round, or null when no poll is open.
const openPollOf = (activity: PollActivity | null) =>
  activity?.type === 'poll' && activity.phase === 'open'
    ? `${activity.round ?? ''}/${activity.number}`
    : null;

// The guest page's tabs at the bottom (Q8, D1, SW-569 C10): Slide, with the reaction row under the activity card;
// Questions, with the list, the Ask bar and the ask sheet, while questions are on; and Files, while the room has one. It
// provides useAskSheet. With Slide alone there is no tab bar. In the landscape slide-only layout the Slide panel lays
// out as SW-5's page did (display: contents), the other panels, the tab bar and the reaction row hide, as the header
// does. When the tab showing goes away the guest lands on Slide, on the Slide tab or, with the bar gone too, on the
// Slide panel. A file arriving is said once.
// The Questions tab names its count of open questions, and the Files tab its count of files; the Slide tab carries a dot
// while a poll is open and another tab is showing. D7: a poll opening then switches to Slide, unless the ask sheet is open, when
// pollJustOpened is set until the sheet closes. A poll already open when the guest chose Questions doesn't pull them back.
// A question (an activity with `ask`) and a quiz (one with `quiz`) do all of this as a poll does, in their own words.
export function GuestTabs({
  tab,
  onTab,
  activity,
  room,
  code,
  files,
  presenter,
  children,
}: GuestTabsProps) {
  const t = useT();
  const { questions } = useQuestions();
  // Two panes: the slide stays on the left whichever tab shows; the tabs only change the right pane (D1).
  const two = useGuestLayout().layout === 'two';
  const [open, setOpen] = useState(false);
  const [pollJustOpened, setPollJustOpened] = useState(false);

  // D7, worked out while rendering so the switch lands before the paint: a new open poll, seen with Questions showing.
  const openPoll = openPollOf(activity);
  const [seenPoll, setSeenPoll] = useState(openPoll);
  // What last opened, kept while the note or the banner about it may still show.
  const asks: boolean | 'quiz' = activity?.quiz ? 'quiz' : activity?.ask !== undefined;
  const [openedAsk, setOpenedAsk] = useState(asks);
  const [switches, setSwitches] = useState(0);
  // What a screen reader hears, in two lines so that neither hides the other. That the switch happened (the hidden panel
  // can't say it): cleared when the guest leaves Slide again, so the next switch changes the text and is heard.
  const [switchNote, setSwitchNote] = useState(false);
  // And the files that arrived, as the sentence was then: a later change of language doesn't say them again.
  const [arrival, setArrival] = useState('');
  const [fileNote, setFileNote] = useState('');
  // Every file this phone has had since it joined, so each is said once. Those there at the join did not arrive.
  const [heard, setHeard] = useState<ReadonlySet<string> | null>(null);
  const questionsPanel = useRef<HTMLDivElement>(null);
  const filesPanel = useRef<HTMLDivElement>(null);
  const slideTabButton = useRef<HTMLButtonElement>(null);
  const slideStart = useRef<HTMLSpanElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const reactions = useRef<HTMLDivElement>(null);
  // The heights of the bar's box and of the reactions pinned above it, while they are pinned over files.
  const [pinnedHeights, setPinnedHeights] = useState({ bar: 0, reactions: 0 });

  const on = room !== null && room.questions !== 'off';
  const hasFiles = files !== null && files.length > 0;
  const tabs: GuestTab[] = ['slide'];
  if (on) tabs.push('questions');
  if (hasFiles) tabs.push('files');
  const bar = tabs.length > 1;

  // The tab showing has gone. GuestQa already renders Slide, so it is seen here as the tab before this render.
  const [before, setBefore] = useState(tab);
  const [landed, setLanded] = useState(false);
  const [landings, setLandings] = useState(0);
  if (before !== tab) {
    setBefore(tab);
    if (!tabs.includes(before)) {
      setLandings((n) => n + 1);
      if (!bar) setLanded(true);
    }
  }
  useLayoutEffect(() => {
    if (landings === 0) return;
    // Only focus that went with the tab is moved: a control that is still on the screen keeps it.
    const at = document.activeElement;
    if (at !== null && at !== document.body && at.getClientRects().length > 0) {
      // The marker was rendered to take the focus: it goes again.
      queueMicrotask(() => setLanded(false));
      return;
    }
    (slideTabButton.current ?? slideStart.current)?.focus();
  }, [landings]);

  if (files !== null && (heard === null || files.some((file) => !heard.has(file.id)))) {
    const arrived = heard === null ? [] : files.filter((file) => !heard.has(file.id));
    setHeard(new Set([...(heard ?? []), ...files.map((file) => file.id)]));
    if (arrived.length > 0) setArrival(arrived.map((file) => newFile(t, file.name)).join('. '));
  }
  // The files' line is filled a frame after it is on the page: a screen reader may miss text that arrives with its region.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setFileNote(arrival));
    return () => cancelAnimationFrame(frame);
  }, [arrival]);
  if (seenPoll !== openPoll) {
    setSeenPoll(openPoll);
    if (openPoll !== null) setOpenedAsk(asks);
    if (openPoll !== null && tab !== 'slide') {
      // The sheet is over Questions only: one left open when questions were turned off holds nothing back.
      if (open && tab === 'questions') setPollJustOpened(true);
      else {
        setSwitches((n) => n + 1);
        setSwitchNote(true);
      }
    }
  }
  // The tab is GuestQa's, so the switch is asked for once per poll opening, after this render and before the paint.
  const switched = useRef(0);
  useLayoutEffect(() => {
    if (switches === switched.current) return;
    switched.current = switches;
    // Focus inside the panel that hides would be lost to the page: move it to the Slide tab.
    const hiding = [questionsPanel.current, filesPanel.current];
    if (hiding.some((panel) => panel?.contains(document.activeElement)))
      slideTabButton.current?.focus();
    onTab('slide');
  }, [switches, onTab]);

  const sheet = useMemo<AskSheetValue>(
    () => ({
      open,
      show: () => {
        setPollJustOpened(false);
        setOpen(true);
      },
      close: () => {
        setPollJustOpened(false);
        setOpen(false);
      },
      goToPoll: () => {
        setPollJustOpened(false);
        setOpen(false);
        onTab('slide');
      },
      pollJustOpened,
    }),
    [open, pollJustOpened, onTab],
  );

  const openCount = questions.filter((q) => q.state === 'open').length;
  const pollDot = openPoll !== null && tab !== 'slide';
  // A poll's or a question's card, the slide's files over the activity card, or the Files tab's list can make the page
  // longer than the phone, and the page does the scrolling: the reactions and tabs stay at the foot of the screen over it.
  // Not on a screen too short to spare the room.
  const filesHere = files !== null && files.some((file) => file.here);
  const pinned = !two && (activity?.type === 'poll' || filesHere || (tab === 'files' && hasFiles));
  // Three tabs can wrap onto two rows, so with files the reactions stick above whatever height the bar's box has, and a
  // file's Get that takes the focus is scrolled clear of both.
  const followsFoot = pinned && hasFiles;
  useLayoutEffect(() => {
    const box = foot.current;
    const row = reactions.current!;
    if (!followsFoot || box === null) return;
    const observer = new ResizeObserver(() =>
      setPinnedHeights({ bar: box.offsetHeight, reactions: row.offsetHeight }),
    );
    observer.observe(box);
    observer.observe(row);
    return () => observer.disconnect();
  }, [followsFoot]);
  // Read by GuestFileRow's Get as its scroll margin.
  const covered =
    followsFoot && pinnedHeights.bar > 0
      ? ({ '--sw-covered': `${pinnedHeights.bar + pinnedHeights.reactions}px` } as CSSProperties)
      : undefined;
  // For the card under a Q&A slide. Focus was in the panel that hides, so it goes to the tab that is now selected.
  const openQuestions = useCallback(() => {
    setSwitchNote(false);
    onTab('questions');
    document.getElementById('qa-tab-questions')?.focus();
  }, [onTab]);
  // One tree with and without the tab bar, so SW-5's slide and SW-6's poll card (and a guest's unsent picks) are never
  // remounted when the presenter turns questions on or off or hands out a file. Without the bar, the Slide panel is display: contents with no tab
  // semantics, so the page lays out exactly as SW-5's. Panels hide with classes, not the hidden attribute, so the
  // landscape slide-only layout can show the slide whichever tab is chosen.
  // In two panes the slide stays visible whichever tab is chosen, so only the selected tab's panel keeps the tabpanel
  // role: the Slide panel is then plain content while Questions is selected.
  const slideIsPanel = !two || tab === 'slide';
  const slidePanel = bar
    ? {
        id: 'qa-panel-slide',
        role: slideIsPanel ? 'tabpanel' : undefined,
        'aria-labelledby': slideIsPanel ? 'qa-tab-slide' : undefined,
        'data-testid': QA_TABS_TEST_IDS.slidePanel,
        className: two
          ? 'contents'
          : `${tab === 'slide' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col gap-3 [@media(orientation:landscape)_and_(max-height:500px)]:contents`,
      }
    : { className: 'contents' };

  const choose = (next: GuestTab) => {
    if (next !== 'slide') setSwitchNote(false);
    onTab(next);
  };

  // The arrow keys, Home and End move between the tabs that show and select the one they land on (the tablist pattern);
  // only the selected tab is a tab stop.
  const onTabKeys = (event: KeyboardEvent<HTMLElement>) => {
    const at = tabs.indexOf(tab);
    const to =
      event.key === 'ArrowRight'
        ? at + 1
        : event.key === 'ArrowLeft'
          ? at - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? -1
              : null;
    if (to === null) return;
    event.preventDefault();
    const next = tabs.at(to % tabs.length)!;
    choose(next);
    event.currentTarget.querySelector<HTMLElement>(`#qa-tab-${next}`)?.focus();
  };

  return (
    <AskSheetContext value={sheet}>
      <div {...slidePanel} style={covered}>
        {landed && (
          <span
            ref={slideStart}
            tabIndex={-1}
            onBlur={(event) => {
              // A switch to another app or tab blurs it while it stays the focused element: the marker stays.
              if (event.target !== document.activeElement) setLanded(false);
            }}
            data-testid={GUEST_FILE_TEST_IDS.slideStart}
            className="sr-only"
          >
            {t('Slide')}
          </span>
        )}
        <OpenQuestionsContext value={room?.questions === 'open' ? openQuestions : null}>
          {children}
        </OpenQuestionsContext>
        {/* A box of its own so it can be placed in the right pane and ordered after the activity card; empty (no
            reactions) it takes no room. */}
        <div
          ref={reactions}
          style={
            followsFoot && pinnedHeights.bar > 0
              ? ({ '--sw-foot': `${pinnedHeights.bar}px` } as CSSProperties)
              : undefined
          }
          className={`empty:hidden [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? `${styles.react} mb-3` : 'order-3 shrink-0'} ${
            pinned
              ? `z-10 bg-(--sw-night) shadow-[-1rem_0_0_var(--sw-night),1rem_0_0_var(--sw-night)] [@media(min-height:31rem)]:sticky ${hasFiles ? '[@media(min-height:31rem)]:bottom-[var(--sw-foot,4.5rem)]' : bar ? '[@media(min-height:31rem)]:bottom-[4.5rem]' : '[@media(min-height:31rem)]:bottom-2'}`
              : ''
          }`}
        >
          <ReactionRow presenter={presenter} />
        </div>
      </div>
      <p role="status" className="sr-only">
        {!switchNote
          ? ''
          : openedAsk === 'quiz'
            ? switchedToQuiz(t)
            : openedAsk
              ? switchedToSlide(t)
              : t('A poll just opened. Showing the Slide tab.')}
      </p>
      {/* Only once the phone has had a file: a talk without files keeps its one line. */}
      {heard !== null && heard.size > 0 && (
        <p role="status" className="sr-only">
          {fileNote}
        </p>
      )}
      {on && (
        <div
          ref={questionsPanel}
          id="qa-panel-questions"
          role="tabpanel"
          aria-labelledby="qa-tab-questions"
          data-testid={QA_TABS_TEST_IDS.questionsPanel}
          className={`${tab === 'questions' ? 'flex' : 'hidden'} relative min-h-0 flex-1 flex-col gap-3 [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? `${styles.q} mb-3` : ''}`}
        >
          <QuestionList presenter={presenter} />
          <AskBar />
          <QuestionOpenedContext value={openedAsk}>
            <AskSheet presenter={presenter} />
          </QuestionOpenedContext>
        </div>
      )}
      {hasFiles && (
        <div
          ref={filesPanel}
          id="qa-panel-files"
          role="tabpanel"
          aria-labelledby="qa-tab-files"
          style={covered}
          data-testid={GUEST_FILE_TEST_IDS.panel}
          className={`${tab === 'files' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col overflow-y-auto [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? `${styles.q} mb-3 min-h-40! [contain:size]` : ''}`}
        >
          <FilesPanel code={code} files={files} />
        </div>
      )}
      {bar && (
        // While pinned, a square box behind the bar hides the card sliding under it, round the bar's corners too. Its shadow
        // fills the page's side padding, as the reactions' does, so the two look like one bar and not a box on the page. It
        // is a box of its own, so the bar is no taller than its tabs; otherwise it is display: contents.
        <div
          ref={foot}
          className={
            pinned
              ? 'z-10 -mt-3 -mb-2 shrink-0 bg-(--sw-night) pt-3 pb-2 shadow-[-1rem_0_0_var(--sw-night),1rem_0_0_var(--sw-night)] [@media(min-height:31rem)]:sticky [@media(min-height:31rem)]:bottom-0 [@media(orientation:landscape)_and_(max-height:500px)]:hidden'
              : 'contents'
          }
        >
          <div
            role="tablist"
            aria-label={t('Guest page')}
            data-testid={QA_TABS_TEST_IDS.bar}
            onKeyDown={onTabKeys}
            className={`flex shrink-0 flex-wrap gap-1 rounded-[14px] bg-white/10 p-1 [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? styles.tabs : ''}`}
          >
            <button
              ref={slideTabButton}
              id="qa-tab-slide"
              type="button"
              role="tab"
              aria-selected={tab === 'slide'}
              tabIndex={tab === 'slide' ? 0 : -1}
              aria-controls="qa-panel-slide"
              data-testid={QA_TABS_TEST_IDS.slideTab}
              className={TAB_CLASS}
              onClick={() => onTab('slide')}
            >
              {t('Slide')}
              {pollDot && (
                <span
                  role="img"
                  aria-label={
                    asks === 'quiz'
                      ? quizOpenLabel(t)
                      : asks
                        ? openDotLabel(t)
                        : t('A poll is open')
                  }
                  data-testid={QA_TABS_TEST_IDS.slideDot}
                  className="size-2 rounded-full bg-[#4ade80]"
                />
              )}
            </button>
            {on && (
              <button
                id="qa-tab-questions"
                type="button"
                role="tab"
                aria-selected={tab === 'questions'}
                tabIndex={tab === 'questions' ? 0 : -1}
                aria-controls="qa-panel-questions"
                data-testid={QA_TABS_TEST_IDS.questionsTab}
                className={TAB_CLASS}
                aria-label={
                  openCount > 0
                    ? t('{count, plural, one {Questions, # open} other {Questions, # open}}', {
                        count: openCount,
                      })
                    : t('Questions')
                }
                onClick={() => choose('questions')}
              >
                {t('Questions')}
                {openCount > 0 && (
                  <span aria-hidden data-testid={QA_TABS_TEST_IDS.questionsBadge} className={BADGE}>
                    {openCount}
                  </span>
                )}
              </button>
            )}
            {hasFiles && (
              <button
                id="qa-tab-files"
                type="button"
                role="tab"
                aria-selected={tab === 'files'}
                tabIndex={tab === 'files' ? 0 : -1}
                aria-controls="qa-panel-files"
                data-testid={GUEST_FILE_TEST_IDS.tab}
                className={TAB_CLASS}
                aria-label={filesTabLabel(t, files.length)}
                onClick={() => choose('files')}
              >
                {filesLabel(t)}
                <span aria-hidden data-testid={GUEST_FILE_TEST_IDS.tabBadge} className={BADGE}>
                  {files.length}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </AskSheetContext>
  );
}

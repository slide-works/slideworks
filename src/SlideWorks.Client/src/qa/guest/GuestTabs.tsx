import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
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

export type GuestTab = 'slide' | 'questions';

export type GuestTabsProps = {
  // The tab showing, held by GuestQa so the questions provider knows when Questions is showing.
  tab: GuestTab;
  onTab(tab: GuestTab): void;
  // The audience state's activity: a poll opening while Questions is showing switches to Slide (D7).
  activity: PollActivity | null;
  // The audience state's room: no tab bar when it is null or its questions are off.
  room: QaRoom | null;
  presenter: string;
  // The Slide tab: SW-5's slide, progress and activity card.
  children: ReactNode;
};

const TAB_CLASS =
  'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-semibold text-white transition-colors aria-selected:bg-white aria-selected:text-(--sw-night) focus-visible:outline-2 focus-visible:outline-(--sw-accent-glow) motion-reduce:duration-0';

// The open poll in the audience state's activity, as one value per round, or null when no poll is open.
const openPollOf = (activity: PollActivity | null) =>
  activity?.type === 'poll' && activity.phase === 'open'
    ? `${activity.round ?? ''}/${activity.number}`
    : null;

// The guest page's two tabs at the bottom (Q8, D1): Slide, with the reaction row under the activity card, and Questions,
// with the list, the Ask bar and the ask sheet. It provides useAskSheet. With questions off there is no tab bar and only
// the Slide tab's content. In the landscape slide-only layout the Slide panel lays out as SW-5's page did (display:
// contents), the Questions panel, the tab bar and the reaction row hide, as the header does.
// The Questions tab names its count of open questions; the Slide tab carries a dot while a poll is open and Questions
// is showing. D7: a poll opening while Questions is showing switches to Slide, unless the ask sheet is open, when
// pollJustOpened is set until the sheet closes. A poll already open when the guest chose Questions doesn't pull them back.
// A question (an activity with `ask`) and a quiz (one with `quiz`) do all of this as a poll does, in their own words.
export function GuestTabs({ tab, onTab, activity, room, presenter, children }: GuestTabsProps) {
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
  // What a screen reader hears when the switch happens: the hidden Questions panel can't say it. Cleared when the guest
  // chooses Questions again, so the next switch changes the text and is heard.
  const [switchNote, setSwitchNote] = useState(false);
  const questionsPanel = useRef<HTMLDivElement>(null);
  const slideTabButton = useRef<HTMLButtonElement>(null);
  if (seenPoll !== openPoll) {
    setSeenPoll(openPoll);
    if (openPoll !== null) setOpenedAsk(asks);
    if (openPoll !== null && tab === 'questions') {
      if (open) setPollJustOpened(true);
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
    // Focus inside the Questions panel would be lost to the page when the panel hides: move it to the Slide tab.
    if (questionsPanel.current?.contains(document.activeElement)) slideTabButton.current?.focus();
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
  const pollDot = openPoll !== null && tab === 'questions';

  const on = room !== null && room.questions !== 'off';
  // A poll's or a question's card can be longer than the phone, and the page does the scrolling: the reactions and tabs
  // stay at the foot of the screen over it. Not on a screen too short to spare the room.
  const pinned = !two && activity?.type === 'poll';
  // For the card under a Q&A slide. Focus was in the panel that hides, so it goes to the tab that is now selected.
  const openQuestions = useCallback(() => {
    setSwitchNote(false);
    onTab('questions');
    document.getElementById('qa-tab-questions')?.focus();
  }, [onTab]);
  // One tree whether questions are on or off, so SW-5's slide and SW-6's poll card (and a guest's unsent picks) are never
  // remounted when the presenter turns questions on or off. Off, the Slide panel is display: contents with no tab
  // semantics, so the page lays out exactly as SW-5's. Panels hide with classes, not the hidden attribute, so the
  // landscape slide-only layout can show the slide whichever tab is chosen.
  // In two panes the slide stays visible whichever tab is chosen, so only the selected tab's panel keeps the tabpanel
  // role: the Slide panel is then plain content while Questions is selected.
  const slideIsPanel = !two || tab === 'slide';
  const slidePanel = on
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

  // The arrow keys, Home and End move between the two tabs and select the one they land on (the tablist pattern); only
  // the selected tab is a tab stop.
  const onTabKeys = (event: KeyboardEvent<HTMLElement>) => {
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowLeft'
        ? tab === 'slide'
          ? 'questions'
          : 'slide'
        : event.key === 'Home'
          ? 'slide'
          : event.key === 'End'
            ? 'questions'
            : null;
    if (next === null) return;
    event.preventDefault();
    if (next === 'questions') setSwitchNote(false);
    onTab(next);
    event.currentTarget
      .querySelector<HTMLElement>(next === 'slide' ? '#qa-tab-slide' : '#qa-tab-questions')
      ?.focus();
  };

  return (
    <AskSheetContext value={sheet}>
      <div {...slidePanel}>
        <OpenQuestionsContext value={room?.questions === 'open' ? openQuestions : null}>
          {children}
        </OpenQuestionsContext>
        {/* A box of its own so it can be placed in the right pane and ordered after the activity card; empty (no
            reactions) it takes no room. */}
        <div
          className={`empty:hidden [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? `${styles.react} mb-3` : 'order-3 shrink-0'} ${
            pinned
              ? `z-10 bg-(--sw-night) shadow-[-1rem_0_0_var(--sw-night),1rem_0_0_var(--sw-night)] [@media(min-height:31rem)]:sticky ${on ? '[@media(min-height:31rem)]:bottom-[4.5rem]' : '[@media(min-height:31rem)]:bottom-2'}`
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
      {on && (
        // While pinned, a square box behind the bar hides the card sliding under it, round the bar's corners too. Its shadow
        // fills the page's side padding, as the reactions' does, so the two look like one bar and not a box on the page. It
        // is a box of its own, so the bar is no taller than its tabs; otherwise it is display: contents.
        <div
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
            className={`flex shrink-0 gap-1 rounded-[14px] bg-white/10 p-1 [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? styles.tabs : ''}`}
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
              onClick={() => {
                setSwitchNote(false);
                onTab('questions');
              }}
            >
              {t('Questions')}
              {openCount > 0 && (
                <span
                  aria-hidden
                  data-testid={QA_TABS_TEST_IDS.questionsBadge}
                  className="rounded-full bg-(--sw-accent) px-1.5 py-[3px] text-[10.5px] leading-none font-bold text-white tabular-nums"
                >
                  {openCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}
    </AskSheetContext>
  );
}

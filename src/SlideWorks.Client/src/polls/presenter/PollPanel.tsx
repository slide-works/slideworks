import { useEffect, useRef, useState } from 'react';
import {
  usePresenterPollKeys,
  type PresenterPollKeyActions,
} from '../../presentation/presenter/usePresenterKeys';
import { TimeLeft } from '../../time/presenter/TimeLeft';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import type { PollControlView, PollPhase, PollResults } from '../types';
import { POLL_PANEL_TEST_IDS, pollPanelHistoryRoundTestId } from '../testIds';
import { PollPanelBars } from './PollPanelBars';
import { availablePollActions, PollPanelButtons } from './PollPanelButtons';
import { usePollControl, type PollAction } from './usePollControl';
import { inQuestionWords } from './pollMessages';
import { QuizPanel } from '../../quiz/presenter/QuizPanel';
import { useIsQuizView } from '../../quiz/presenter/QuizShowContext';
import { leadOf, type LeadPart } from '../../questions/presenter/leads';
import {
  QUESTION_HIDDEN_UNTIL_CLOSE,
  phonesShowResults,
  questionSettings,
} from '../../questions/presenter/questionWords';

type Props = {
  deckId: string;
  // Something is open on top of the presenter window (the overview, the phone dialog): the poll's keys do nothing.
  overlayOpen?: boolean;
};

const PHASE_LABELS: Readonly<Record<PollPhase, string>> = {
  draft: 'Draft',
  open: 'Open',
  closed: 'Closed',
};

const PHASE_DOTS: Readonly<Record<PollPhase, string>> = {
  draft: 'bg-[#94a3b8]',
  open: 'bg-[#4ade80]',
  closed: 'bg-[#8ea5ff]',
};

const RESULTS_LABELS: Readonly<Record<PollResults, string>> = {
  live: 'Live',
  afterAnswer: 'After answering',
  afterClose: 'After close',
};

// "Pick one · Live", "Pick up to 2 · After close"; on a question "1 to 5 · Live"; with a time limit " · 60 s" after it.
function settingsOf({ settings, ask, options }: PollControlView): string {
  const pick = ask
    ? questionSettings(ask, options.length)
    : settings.pick === 'one'
      ? 'Pick one'
      : settings.max === null
        ? 'Pick several'
        : `Pick up to ${settings.max}`;
  const limit = settings.limit === undefined ? '' : ` · ${settings.limit} s`;
  return `${pick} · ${RESULTS_LABELS[settings.results]}${limit}`;
}

// "93% of 41 here now", or "of 41 here" for a round that is over. Not "joined": the live chip's "joined" counts everyone
// who has joined the session and never goes down, while joined here is the guests connected now, which drops as phones sleep or people leave after answering,
// so only the percentage is capped at 100; the numbers are shown as they are. No percentage when nobody is joined.
function rateOf({ answered, joined }: { answered: number; joined: number }, now = false): string {
  const here = now ? 'here now' : 'here';
  if (joined === 0) return `0 ${here}`;
  return `${Math.min(100, Math.round((answered / joined) * 100))}% of ${joined} ${here}`;
}

// What the room sees. The presenter always sees the counts; this says whether the room does too (roomSeesCounts).
function roomOf(control: PollControlView): string {
  if (control.phase === 'draft')
    return `Round ${control.number} is not open yet. The room sees it once you open it.`;
  if (control.phase === 'closed') return 'The room sees the final result.';
  if (control.revealed) return 'Revealed: the room sees these results.';
  if (control.roomSeesCounts) return 'The room sees these results.';
  if (
    control.settings.results === 'afterAnswer' &&
    (!control.ask || phonesShowResults(control.ask))
  )
    return 'Hidden from the room. Each guest sees them after answering.';
  return control.ask ? QUESTION_HIDDEN_UNTIL_CLOSE : 'Hidden from the room until the poll closes.';
}

const KBD = 'rounded border border-[#334155] px-1 font-mono';

// A question's one line in place of the bars. A long text is cut with an ellipsis, so the words and numbers around it
// stay whole, and has all of itself as its title. On a tablet, where no title can be read, it wraps instead. Two texts share the room left evenly, and neither takes more than it
// needs, so a long one is cut before a short one is. A grid's line and a guess's are two sentences: the second goes
// below the first when the two don't fit side by side, so four texts, or two large numbers, don't share one line's room.
function Lead({ parts, wrap }: { parts: LeadPart[]; wrap: boolean }) {
  // A sentence ends at fixed words that end with ". ".
  const sentences: LeadPart[][] = [[]];
  for (const part of parts) {
    sentences[sentences.length - 1].push(part);
    if (typeof part === 'string' && part.endsWith('. ')) sentences.push([]);
  }
  const words = (sentence: LeadPart[]) =>
    sentence.map((part, index) =>
      typeof part === 'string' ? (
        <span key={index} className="shrink-0">
          {part}
        </span>
      ) : (
        <span
          key={index}
          title={part.text}
          className={`max-w-max min-w-0 flex-1 ${wrap ? 'wrap-anywhere whitespace-pre-wrap' : 'truncate'}`}
        >
          {part.text}
        </span>
      ),
    );
  return (
    <p
      data-testid={POLL_PANEL_TEST_IDS.summary}
      className={`flex min-w-0 whitespace-pre ${sentences.length > 1 ? 'flex-wrap' : ''}`}
    >
      {sentences.length === 1
        ? words(parts)
        : sentences.map((sentence, index) => (
            <span key={index} className="flex max-w-full min-w-0">
              {words(sentence)}
            </span>
          ))}
    </p>
  );
}

const answersOf = (count: number) => (count === 1 ? '1 answer' : `${count} answers`);

// The poll panel in the presenter window (SW-6 V8): the poll's state and round, its settings, the answer count and the
// rate, a bar per option with its count, what the room sees, the controls the phase allows, earlier rounds of this
// session and the keys (P open or close, R reveal, A show answer). A question (SW-10) has one line that sums up its
// results where a poll has its bars, and says "question" where a poll says "poll". On a slide with no poll it shows nothing on screen:
// only its "No poll on this slide." for assistive technology, so SW-4's window looks as it did. A failed call's message
// shows in the panel, also on a slide whose poll couldn't be read.
export function PollPanel(props: Props) {
  const { control } = usePollControl(props.deckId);
  // A quiz slide has its own panel, keys included (SW-11).
  if (useIsQuizView(control)) return <QuizPanel {...props} />;
  return <PollOnlyPanel {...props} />;
}

function PollOnlyPanel({ deckId, overlayOpen = false }: Props) {
  const poll = usePollControl(deckId);
  const { control, error } = poll;
  const tablet = usePresenterTablet() !== null;
  const [busy, setBusy] = useState(false);
  // The same, read synchronously, so two presses before a render still send one call.
  const sending = useRef(false);
  const root = useRef<HTMLElement>(null);
  // Whether focus was last inside the panel, to tell a button that went away from focus put elsewhere.
  const focusInside = useRef(false);

  const run = async (action: PollAction) => {
    if (sending.current) return;
    sending.current = true;
    const hadFocus = root.current?.contains(document.activeElement) ?? false;
    setBusy(true);
    const send: Record<PollAction, () => Promise<void>> = {
      open: poll.open,
      close: poll.close,
      reveal: poll.reveal,
      showAnswer: poll.showAnswer,
      newRound: poll.newRound,
      addTime: poll.addTime,
    };
    await send[action]();
    sending.current = false;
    setBusy(false);
    // The button pressed may be gone now (Close gives way to New round): keep focus in the panel, not on the page.
    if (hadFocus && !root.current?.contains(document.activeElement)) root.current?.focus();
  };

  // A round can end by itself, when its time runs out: the button that had focus goes with it.
  const phase = control?.phase;
  useEffect(() => {
    // No poll on the slide: the panel is gone with whatever had focus, and takes none on a later poll slide.
    if (phase === undefined) focusInside.current = false;
    else if (focusInside.current && document.activeElement === document.body) root.current?.focus();
  }, [phase]);

  const available = control === null ? null : availablePollActions(control);
  const keys: PresenterPollKeyActions | null =
    available === null || busy
      ? null
      : {
          togglePoll: available.has('open')
            ? () => void run('open')
            : available.has('close')
              ? () => void run('close')
              : undefined,
          reveal: available.has('reveal') ? () => void run('reveal') : undefined,
          showAnswer: available.has('showAnswer') ? () => void run('showAnswer') : undefined,
        };
  usePresenterPollKeys(keys, overlayOpen);

  if (control === null && error === null) {
    return (
      <section data-testid={POLL_PANEL_TEST_IDS.panel} aria-label="Poll" className="sr-only">
        <p data-testid={POLL_PANEL_TEST_IDS.empty}>No poll on this slide.</p>
      </section>
    );
  }

  const question = control?.ask !== undefined;
  // A guess with no real number never has an answer to show, so its keys leave A out.
  const answerKey = control?.ask?.type !== 'guess' || control.settings.answer !== undefined;
  const heading = question ? 'Question' : 'Poll';
  const lead = control === null ? null : leadOf(control);
  const earlier = control?.rounds.filter((round) => round.number < control.number) ?? [];

  return (
    <section
      ref={root}
      data-testid={POLL_PANEL_TEST_IDS.panel}
      aria-label={control ? `${heading}: ${control.question}` : heading}
      tabIndex={-1}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        // Focus left for another element, or for the page. A button removed with focus keeps the flag: it is no longer
        // connected.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focusInside.current = false;
      }}
      className="grid min-w-0 content-start gap-2 outline-none"
    >
      <h2 className="text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">
        {heading}
      </h2>
      <div className="grid gap-3 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3">
        {control === null ? (
          <p data-testid={POLL_PANEL_TEST_IDS.empty} className="text-[#94a3b8] italic">
            No poll on this slide.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                data-testid={POLL_PANEL_TEST_IDS.state}
                data-phase={control.phase}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] uppercase data-[phase=open]:bg-[#4ade80]/15 data-[phase=open]:text-[#86efac] forced-colors:border forced-colors:border-[CanvasText]"
              >
                <span
                  className={`size-1.5 rounded-full ${PHASE_DOTS[control.phase]}`}
                  aria-hidden="true"
                />
                {PHASE_LABELS[control.phase]}
              </span>
              {control.clock && <TimeLeft clock={control.clock} />}
              <span
                data-testid={POLL_PANEL_TEST_IDS.round}
                className="font-mono text-xs text-[#94a3b8]"
              >
                round {control.number}
              </span>
              <span
                data-testid={POLL_PANEL_TEST_IDS.settings}
                className="ml-auto text-xs text-[#94a3b8]"
              >
                {settingsOf(control)}
              </span>
            </div>
            <p
              className={`font-semibold wrap-anywhere ${tablet ? '' : 'sm:truncate'}`}
              title={control.question}
            >
              {control.question}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span data-testid={POLL_PANEL_TEST_IDS.answered}>
                <span className="text-2xl font-bold tabular-nums">{control.answered}</span>{' '}
                {control.answered === 1 ? 'answer' : 'answers'}
              </span>
              <span
                data-testid={POLL_PANEL_TEST_IDS.rate}
                className="ml-auto rounded-md bg-[#1e2a4a] px-2 py-0.5 text-xs text-[#a5b8ff]"
              >
                {rateOf(control, control.phase !== 'closed')}
              </span>
            </div>
            {!question && <PollPanelBars control={control} wrap={tablet} />}
            {lead !== null && <Lead parts={lead} wrap={tablet} />}
            <p data-testid={POLL_PANEL_TEST_IDS.room} className="text-xs text-[#94a3b8]">
              {roomOf(control)}
            </p>
          </>
        )}
        {/* On a tablet the panel is low and scrolls: what runs the poll stays at its foot. With a mouse the wrapper
            takes no part in the layout. */}
        <div
          className={
            tablet
              ? 'sticky bottom-0 -mx-4 grid gap-2 border-t border-[#1f2937] bg-[#111827] px-4 py-2'
              : 'contents'
          }
        >
          {control !== null && (
            <PollPanelButtons control={control} busy={busy} onAction={(a) => void run(a)} />
          )}
          {error !== null && (
            <p
              data-testid={POLL_PANEL_TEST_IDS.error}
              role="alert"
              className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
            >
              {question ? inQuestionWords(error) : error}
            </p>
          )}
        </div>
        {earlier.length > 0 && (
          <ul
            data-testid={POLL_PANEL_TEST_IDS.history}
            aria-label="Earlier rounds"
            className="grid gap-0.5 border-t border-[#1f2937] pt-2 text-xs text-[#94a3b8]"
          >
            {earlier.map((round) => (
              <li key={round.number} data-testid={pollPanelHistoryRoundTestId(round.number)}>
                Round {round.number}: {answersOf(round.answered)}, {rateOf(round)}, kept
              </li>
            ))}
          </ul>
        )}
        {control !== null && (
          <p
            data-testid={POLL_PANEL_TEST_IDS.keys}
            className="text-[11px] text-[#94a3b8] pointer-coarse:hidden"
          >
            {question ? (
              <>
                Keys: <kbd className={KBD}>P</kbd> open or close, <kbd className={KBD}>R</kbd>{' '}
                reveal
                {answerKey && (
                  <>
                    , <kbd className={KBD}>A</kbd> show the answer
                  </>
                )}
              </>
            ) : (
              <>
                <kbd className={KBD}>P</kbd> open or close the poll · <kbd className={KBD}>R</kbd>{' '}
                reveal · <kbd className={KBD}>A</kbd> show answer
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

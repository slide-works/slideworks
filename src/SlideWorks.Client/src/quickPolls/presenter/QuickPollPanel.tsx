import { useContext, useEffect, useRef, useState } from 'react';
import { PollPanelBars } from '../../polls/presenter/PollPanelBars';
import { focusedEntry } from '../../openResponses/presenter/focusedEntry';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import { usePresenterOpenKeys } from '../../presentation/presenter/usePresenterKeys';
import { grouped } from '../../questions/presenter/questionWords';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { QuickPollContext, useQuickPoll, type QuickPollControlView } from '../useQuickPoll';
import { presetName } from './presets';
import { QuickEntries } from './QuickEntries';
import { QuickPollSaveForm } from './QuickPollSaveForm';
import { QUICK_PANEL_TEST_IDS as IDS } from './testIds';

const TONES = {
  go: 'bg-[#2f5bea] text-white hover:bg-[#3d68f0]',
  stop: 'bg-[#4a1d24] text-[#fecaca] hover:bg-[#5c232c]',
  plain: 'bg-white/10 text-[#e2e8f0] hover:bg-white/15',
} as const;

function rateOf({ answered, joined, phase }: QuickPollControlView): string {
  const here = phase === 'closed' ? 'here' : 'here now';
  if (joined === 0) return `0 ${here}`;
  return `${Math.min(100, Math.round((answered / joined) * 100))}% of ${joined} ${here}`;
}

// A Rating's average or a Number's middle answer, in place of the bars.
function valueOf({ ask, results }: QuickPollControlView): string | null {
  if (ask?.type === 'scales' && results?.type === 'scales') {
    const { average } = results.rows[0];
    return `Average ${average === null ? '–' : average.toFixed(1)} of ${ask.max}`;
  }
  if (results?.type === 'guess')
    return `Middle answer ${results.middle === null ? '–' : grouped(results.middle)}`;
  return null;
}

// What the room sees, and once saved where the slide goes. `seen` names what it sees when nothing is hidden from it.
function roomOf({
  phase,
  quick,
  slide,
  hidden,
  seen,
}: {
  phase: string;
  quick: QuickPollControlView['quick'];
  slide: number;
  hidden: boolean;
  seen: 'results' | 'words' | 'answers';
}): string {
  if (phase === 'closed') {
    if (quick.saved === 'waiting')
      return `Saved. It becomes a slide after slide ${slide} when the talk ends.`;
    if (quick.saved === 'slide') return `Saved. It's a slide after slide ${slide}.`;
    return 'The room sees the final result.';
  }
  if (quick.small)
    return hidden
      ? 'The room sees the small card. Results are hidden until you close it.'
      : 'The room sees the small card.';
  return hidden ? 'Hidden from the room until you close it.' : `The room sees these ${seen}.`;
}

// The presenter window's quick poll panel (SW-619 C7), in the poll panel's place while useQuickPoll has a control or an open one:
// the poll, its answers, what the room sees, the actions C5 allows and, by them, a failed call's message.
export function QuickPollPanel({
  deckId,
  overlayOpen,
}: {
  deckId: string;
  // While something covers the window, H does nothing.
  overlayOpen: boolean;
}) {
  const quickPoll = useQuickPoll(deckId);
  const { control, open, busy, error } = quickPoll;
  // A word cloud's or short text's view has no slide: it was asked on the presenter's.
  const presenterSlide = useContext(QuickPollContext)!.core.slide;
  const alert = useRef<HTMLParagraphElement>(null);
  const tablet = usePresenterTablet() !== null;
  const root = useRef<HTMLElement>(null);
  // Whether focus was last inside the panel, to tell a button that went away from focus put elsewhere.
  const focusInside = useRef(false);
  // The round Save as slide is asking a question for, so a new round on another screen drops the field.
  const [askingFor, setAskingFor] = useState<string | null>(null);

  // A started poll takes the focus the menu left on the page.
  useEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body)
      root.current?.focus();
  }, []);

  // The button pressed, or one another screen's action took away, leaves focus in the panel and not on the page.
  useEffect(() => {
    if (focusInside.current && document.activeElement === document.body) root.current?.focus();
  });

  // A press of P, or a button at the foot of the screen, can leave the message out of sight.
  useEffect(() => {
    alert.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  // H hides the focused entry, as in the slide's own panel. P is AskRoom's.
  const hideFocused = () => {
    const number = focusedEntry(root.current);
    if (open?.entries.find((entry) => entry.number === number)?.hidden === false)
      void quickPoll.hide(number!);
  };
  usePresenterOpenKeys(open === null ? null : { hide: hideFocused }, overlayOpen);

  const current = control ?? open;
  if (current === null) return null;
  const { phase, quick, number } = current;
  const question = current.question!;
  const answered = control === null ? open!.guests : control.answered;
  const slide = control === null ? presenterSlide : control.slide;
  const hidden = control !== null && !control.roomSeesCounts;
  const round = `${quick.id}:${number}`;
  const saveable = phase === 'closed' && quick.saved === 'none';
  const asking = saveable && askingFor === round;
  const value = control === null ? null : valueOf(control);
  // Under the buttons with a mouse, so that a long list never pushes Close out of sight. A tablet's buttons stay at the
  // foot of their box, so there it is above them.
  const entries = open !== null && (
    <QuickEntries
      key={round}
      entries={open.entries}
      kind={open.kind}
      testIds={IDS}
      hide={quickPoll.hide}
      restore={quickPoll.restore}
      listClass="max-h-[min(16rem,22dvh)] min-h-12 gap-1 overflow-y-auto overscroll-contain"
      rowClass="rounded-md bg-white/5 px-2 py-1"
      buttonClass="min-h-9 rounded-md bg-white/10 px-3 text-sm font-semibold text-[#e2e8f0] pointer-coarse:min-h-11 pointer-coarse:min-w-11 forced-colors:border-2 forced-colors:border-[ButtonText] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#8ea5ff]"
    />
  );

  const button = (testId: string, label: string, tone: keyof typeof TONES, act: () => unknown) => (
    <button
      // Its own element, so Close never turns into Back under a finger or a held key.
      key={testId}
      type="button"
      data-testid={testId}
      aria-disabled={busy || undefined}
      className={`min-h-9 rounded-md px-3 text-sm font-semibold pointer-coarse:min-h-11 pointer-coarse:min-w-11 forced-colors:border-2 forced-colors:border-[ButtonText] focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-disabled:opacity-60 ${TONES[tone]}`}
      onClick={(event) => {
        // The second click of a double click is ignored: the button now there is not the one aimed at.
        if (!busy && event.detail <= 1) void act();
      }}
    >
      {label}
    </button>
  );

  return (
    <section
      ref={root}
      data-testid={QUICK_POLL_TEST_IDS.panel}
      aria-label={`Quick poll: ${question || presetName(quick.preset)}`}
      tabIndex={-1}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        // Focus left for another element, or for the page. A button removed with focus keeps the flag.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focusInside.current = false;
      }}
      className="grid min-w-0 content-start gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#8ea5ff]"
    >
      <h2 className="text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">
        Quick poll
      </h2>
      <div className="grid gap-3 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94a3b8]">
          <span
            data-testid={IDS.state}
            data-phase={phase}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-[#e2e8f0] uppercase data-[phase=open]:bg-[#4ade80]/15 data-[phase=open]:text-[#86efac] forced-colors:border forced-colors:border-[CanvasText]"
          >
            <span
              className={`size-1.5 rounded-full ${phase === 'open' ? 'bg-[#4ade80]' : 'bg-[#8ea5ff]'}`}
              aria-hidden="true"
            />
            {phase === 'open' ? 'Open' : 'Closed'}
          </span>
          <span data-testid={IDS.askedOn}>asked on slide {slide}</span>
          {number > 1 && <span className="font-mono">round {number}</span>}
          <span data-testid={IDS.preset} className="ml-auto">
            {presetName(quick.preset)}
          </span>
        </div>
        {question !== '' && (
          <p data-testid={IDS.question} className="font-semibold wrap-anywhere">
            {question}
          </p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span data-testid={IDS.answered}>
            <span className="text-2xl font-bold tabular-nums">{answered}</span>{' '}
            {answered === 1 ? 'answer' : 'answers'}
          </span>
          {/* A word cloud's view doesn't say how many have joined. */}
          {control !== null && (
            <span
              data-testid={IDS.rate}
              className="ml-auto rounded-md bg-[#1e2a4a] px-2 py-0.5 text-xs text-[#a5b8ff]"
            >
              {rateOf(control)}
            </span>
          )}
        </div>
        {control !== null &&
          (value === null ? (
            <PollPanelBars control={control} wrap />
          ) : (
            <p data-testid={IDS.value}>{value}</p>
          ))}
        <p data-testid={IDS.room} role="status" className="text-xs text-[#94a3b8]">
          {roomOf({
            phase,
            quick,
            slide,
            hidden,
            seen: open === null ? 'results' : open.kind === 'word-cloud' ? 'words' : 'answers',
          })}
        </p>
        {tablet && entries}
        {/* On a tablet the panels' box scrolls, and what runs the poll stays at its foot: not on a short screen, where
            the foot would lie over the answers and what the room sees before anything was scrolled. */}
        <div
          className={
            tablet
              ? '-mx-4 border-t border-[#1f2937] bg-[#111827] px-4 py-2 [@media(min-height:50rem)]:sticky [@media(min-height:50rem)]:bottom-0'
              : 'contents'
          }
        >
          {asking ? (
            <QuickPollSaveForm
              busy={busy}
              onSave={(text) => void quickPoll.save(text)}
              onCancel={() => setAskingFor(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {phase === 'open' ? (
                <>
                  {button(IDS.close, 'Close poll', 'stop', quickPoll.close)}
                  {hidden && button(IDS.reveal, 'Reveal results', 'plain', quickPoll.reveal)}
                  {button(IDS.size, quick.small ? 'Show it big' : 'Make it small', 'plain', () =>
                    quickPoll.size(!quick.small),
                  )}
                </>
              ) : (
                <>
                  {button(IDS.back, 'Back to the slide', 'go', quickPoll.back)}
                  {button(IDS.newRound, 'New round', 'plain', quickPoll.round)}
                  {saveable &&
                    button(IDS.save, 'Save as slide', 'plain', () =>
                      question === '' ? setAskingFor(round) : quickPoll.save(),
                    )}
                </>
              )}
            </div>
          )}
          {error !== null && (
            <p
              ref={alert}
              data-testid={IDS.error}
              role="alert"
              className="mt-2 rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
            >
              {error}
            </p>
          )}
        </div>
        {!tablet && entries}
      </div>
    </section>
  );
}

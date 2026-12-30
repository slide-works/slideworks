import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PRESETS } from '../presenter/presets';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import type { QuickPreset } from '../types';
import { useQuickPoll } from '../useQuickPoll';
import { ASK_SHEET_TEST_IDS as IDS, askTileTestId } from './testIds';

// Under this much of the screen, as with the keyboard open on a small phone, the tiles close up to stay in view.
const CRAMPED_PX = 340;
// How long a start holds the sheet open. No call has a time limit, so after this the presenter can leave: a poll that
// opens later shows in the strip, and a late failure in the page's line.
const HELD_MS = 3_000;

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-indigo-300';
const TILE = `grid min-w-0 content-center justify-items-center gap-1 rounded-[14px] border border-slate-700 bg-[#1b2537] px-1.5 py-1.5 text-center text-[15px] leading-tight font-semibold wrap-anywhere active:bg-[#26334d] aria-disabled:opacity-60 forced-colors:border-2 ${FOCUS}`;

// The phone remote's Ask the room sheet (SW-619 C7): a tile starts its poll, with the question typed under them.
// Mounted only while open. The page closes it on Esc, once it can't start a poll and when another phone takes control,
// and puts focus back on the button. It draws useQuickPoll's error while open; the page does otherwise. `onClose` is the
// presenter leaving it, `onStarted` its poll having started.
export function AskSheet({
  deckId,
  onClose,
  onStarted,
}: {
  deckId: string;
  onClose(): void;
  onStarted(): void;
}) {
  const { start, busy, error, clearError } = useQuickPoll(deckId);
  const [question, setQuestion] = useState('');
  const [cramped, setCramped] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const tiles = useRef<HTMLDivElement>(null);
  const pressedBeside = useRef(false);
  // A start this sheet made less than HELD_MS ago.
  const [fresh, setFresh] = useState(false);
  const held = busy && fresh;

  // What failed before the sheet opened is not about anything in it.
  useLayoutEffect(() => clearError(), [clearError]);

  // Modal, so the page behind is inert. Focus goes to the tiles, not the field: the keyboard stays down until asked for.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    tiles.current!.focus({ preventScroll: true });
  }, []);

  // The keyboard shrinks only the visual viewport on iOS and on Chrome for Android, so the sheet follows it.
  useEffect(() => {
    const element = dialog.current!;
    const viewport = window.visualViewport!;
    const follow = () => {
      element.style.bottom = `${Math.max(0, window.innerHeight - (viewport.height + viewport.offsetTop))}px`;
      element.style.maxHeight = `${viewport.height}px`;
      setCramped(viewport.height < CRAMPED_PX);
    };
    follow();
    viewport.addEventListener('resize', follow);
    viewport.addEventListener('scroll', follow);
    return () => {
      viewport.removeEventListener('resize', follow);
      viewport.removeEventListener('scroll', follow);
    };
  }, []);

  const ask = async (preset: QuickPreset) => {
    if (busy) return;
    setFresh(true);
    const timer = setTimeout(() => setFresh(false), HELD_MS);
    const started = await start({ preset, question: question.trim() || undefined });
    clearTimeout(timer);
    setFresh(false);
    if (started) onStarted();
  };
  // Closed by the speaker: the failure they have read here is not said again on the page. Not just after a start: the
  // poll is most likely about to open in front of the room.
  const cancel = () => {
    if (held) return;
    clearError();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      data-testid={QUICK_POLL_TEST_IDS.sheet}
      aria-labelledby="quick-ask-title"
      className="fixed inset-x-0 top-auto bottom-0 mx-auto my-0 max-h-dvh w-full max-w-[28rem] overflow-y-auto overscroll-contain rounded-t-[22px] border-0 border-t border-slate-700 bg-[#111827] p-0 text-slate-100 backdrop:bg-black/55 [@media(orientation:landscape)]:max-w-[36rem]"
      onKeyDown={(event) => {
        // A held Enter clicks a tile again and again: one start for one press.
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
        if (event.key !== 'Escape') return;
        // Esc that ends an input method's composition is its own, and the page must not hear it.
        if (event.nativeEvent.isComposing) event.stopPropagation();
        else if (held) event.preventDefault();
        else clearError();
      }}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // A click that began and ended on the dimmed page: the dialog's own box is covered by what is in it.
      onPointerDown={(event) => {
        pressedBeside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBeside.current && event.target === event.currentTarget) cancel();
      }}
    >
      <div className={`grid grid-cols-1 px-3.5 pb-3.5 ${cramped ? 'gap-1.5' : 'gap-3'}`}>
        {/* Stays at the top as the sheet scrolls, with why a start was refused. */}
        <div
          className={`sticky top-0 z-10 -mx-3.5 grid gap-2 bg-[#111827] px-3.5 ${cramped ? 'pt-1' : 'pt-3'}`}
        >
          <div className="flex flex-wrap items-center gap-x-3">
            <div className="grid min-w-0">
              <h2 id="quick-ask-title" className="text-lg leading-tight font-bold">
                Ask the room
              </h2>
              {/* There before it has words, so they are read when they arrive. Under the heading, so Cancel stays put. */}
              <span role="status" className="text-sm leading-tight text-slate-400">
                {busy && !held ? 'Still starting…' : ''}
              </span>
            </div>
            <button
              type="button"
              data-testid={IDS.cancel}
              aria-disabled={held || undefined}
              className={`ml-auto min-h-11 min-w-11 rounded-lg bg-white/10 px-3 text-sm font-semibold aria-disabled:opacity-60 forced-colors:border-2 ${FOCUS}`}
              onClick={cancel}
            >
              {held ? 'Starting…' : 'Cancel'}
            </button>
          </div>
          {error !== null && (
            <p
              data-testid={IDS.error}
              role="alert"
              className="rounded-lg border border-red-300/40 bg-red-950 px-3 py-2 text-sm text-red-200"
            >
              {error}
            </p>
          )}
        </div>
        <div
          ref={tiles}
          role="group"
          aria-label="Answers"
          tabIndex={-1}
          className={`grid grid-cols-2 rounded-[14px] [@media(orientation:landscape)]:grid-cols-3 ${FOCUS} ${cramped ? 'gap-1.5' : 'gap-2'}`}
        >
          {PRESETS.map(({ preset, name, hint }) => (
            <button
              key={preset}
              type="button"
              data-testid={askTileTestId(preset)}
              aria-disabled={busy || undefined}
              className={`${TILE} ${cramped ? 'min-h-11' : 'min-h-20 [@media(max-height:600px)]:min-h-15'}`}
              onClick={(event) => {
                if (event.detail <= 1) void ask(preset);
              }}
            >
              <span>{name}</span>
              {!cramped && (
                <span className="text-xs font-normal text-[#a3aec2] empty:hidden">
                  {preset === 'number' ? '0 to 100' : hint}
                </span>
              )}
            </button>
          ))}
        </div>
        <textarea
          data-testid={IDS.question}
          aria-label="Question, optional"
          aria-invalid={error?.startsWith('question:') || undefined}
          placeholder="Type a question, or just say it"
          rows={1}
          maxLength={120}
          enterKeyHint="done"
          autoComplete="off"
          className={`block field-sizing-content max-h-[calc(4lh+1.375rem)] min-h-11 w-full min-w-0 resize-none rounded-lg border border-slate-600 bg-[#0a0e16] px-3 py-2.5 text-base leading-snug text-slate-100 placeholder:text-slate-400 aria-invalid:border-red-400 ${FOCUS}`}
          value={question}
          onChange={(event) => setQuestion(event.target.value.replace(/\n/g, ' '))}
          // Done puts the keyboard away, so the tiles are all there to tap.
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            tiles.current!.focus({ preventScroll: true });
          }}
        />
      </div>
    </dialog>
  );
}

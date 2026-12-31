import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import { isOpenPreset } from '../presets';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import type { QuickPreset } from '../types';
import { useQuickPoll } from '../useQuickPoll';
import { PRESETS } from './presets';
import { ASK_MENU_TEST_IDS as IDS, askOptionTestId, askPresetTestId } from './testIds';

const LETTERS = ['A', 'B', 'C', 'D'];

const FIELD =
  'min-h-9 w-full min-w-0 rounded-md border border-[#475569] bg-[#0a0e16] px-2.5 py-1.5 text-sm text-[#f1f5f9] placeholder:text-[#94a3b8] pointer-coarse:min-h-11 pointer-coarse:text-base focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-invalid:border-[#f87171]';
const PRESET =
  'flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-left text-sm font-semibold hover:bg-white/15 forced-colors:border forced-colors:border-[ButtonText] focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-disabled:opacity-60';
const BOX = 'overflow-y-auto overscroll-contain border border-[#3b4760] bg-[#111827] p-0';
// Over the tool bar, on the line of no height the menu is mounted in; its left is set from the button's.
const POPOVER = `absolute bottom-1 z-30 w-[min(30rem,calc(100%-1rem))] max-h-[calc(100dvh-1rem)] rounded-xl shadow-2xl shadow-black/60 ${BOX}`;
const SHEET = `fixed top-auto bottom-0 mx-auto my-0 w-[min(34rem,100%)] max-w-full rounded-t-xl text-[#e2e8f0] backdrop:bg-black/50 ${BOX}`;

// Typing in a field is never a preset's number.
const isField = (target: EventTarget) =>
  target instanceof HTMLInputElement && target.type !== 'checkbox';

// What a range field keeps of what is typed or pasted. Thousands separators go. A point, a minus or an odd comma stays,
// to be told about: dropping it would turn 3.5 into 35. Cut to length last, so a pasted 1,000,000,000 is whole.
function rangeText(text: string): string {
  const kept = text.replace(/[^\d.,-]/g, '');
  const plain = /^\d{1,3}(,\d{3})+$/.test(kept) ? kept.replaceAll(',', '') : kept;
  return plain.slice(0, isWhole(plain) ? 10 : 13);
}
const isWhole = (text: string) => /^\d*$/.test(text);
const numberOf = (text: string) => (text === '' ? undefined : Number(text));

// The presenter window's Ask the room menu (SW-619 C7), a sheet on a tablet. Mounted only while open. The page closes
// it on Esc and once it can't start a poll (so a started one closes it), turns the window's other keys off, and puts
// focus back on the button. It draws useQuickPoll's error while open; the page does otherwise. A refused start leaves
// it open with all that was typed.
export function AskMenu({
  deckId,
  tablet,
  onClose,
}: {
  deckId: string;
  tablet: boolean;
  onClose(): void;
}) {
  const { start, busy, error, clearError } = useQuickPoll(deckId);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [lowest, setLowest] = useState('0');
  const [highest, setHighest] = useState('100');
  const [hide, setHide] = useState(false);
  // A start the server took. The page closes the menu as the poll shows, so a menu still here after one has none:
  // the presenter moved on while it was on its way.
  const [answered, setAnswered] = useState(false);
  const hideOffId = useId();
  const root = useRef<HTMLElement | null>(null);
  const presets = useRef<HTMLDivElement>(null);
  const halfOpen = usePresenterTablet() === 'halfOpen';
  // The server's words name the field a 400 is about.
  const about = /^(question|options|lowest|highest)\b/.exec(error ?? '')?.[1];
  const range = about === 'lowest' || about === 'highest';
  const notWhole = !isWhole(lowest) || !isWhole(highest);

  // What failed before the menu opened is not about anything in it.
  useLayoutEffect(() => clearError(), [clearError]);

  const ask = async (preset: QuickPreset) => {
    // The message by the fields is already there.
    if (preset === 'number' && notWhole) return;
    const started = await start({
      preset,
      question: question.trim() || undefined,
      options: preset === 'abcd' && options.some((text) => text !== '') ? options : undefined,
      lowest: preset === 'number' ? numberOf(lowest) : undefined,
      highest: preset === 'number' ? numberOf(highest) : undefined,
      // Words and answers always show as they arrive (C11).
      hideResults: isOpenPreset(preset) ? undefined : hide || undefined,
    });
    if (started) setAnswered(true);
  };

  useEffect(() => {
    if (!answered) return;
    const page = root.current!.closest('main');
    queueMicrotask(() => {
      // Closing on the same slide, the page gives the button the focus. This was a move, so the window takes it, and
      // Space moves the talk.
      flushSync(onClose);
      page?.focus({ preventScroll: true });
    });
  }, [answered, onClose]);

  useLayoutEffect(() => {
    const box = root.current!;
    if (box instanceof HTMLDialogElement) {
      if (!box.open) box.showModal();
    } else {
      const line = box.parentElement!.getBoundingClientRect();
      const button = document.querySelector(`[data-testid="${QUICK_POLL_TEST_IDS.presenterAsk}"]`);
      const wanted = (button?.getBoundingClientRect().left ?? line.left) - line.left;
      box.style.left = `${Math.max(8, Math.min(wanted, line.width - box.offsetWidth - 8))}px`;
    }
    presets.current!.focus({ preventScroll: true });
    // With a mouse the page scrolls, and the tool bar this stands on can be below the fold.
    box.scrollIntoView({ block: 'nearest' });
  }, [tablet]);

  // Whether the last press began in the popover: a drag out of a field ends beside it and closes nothing.
  const pressedInside = useRef(false);
  // A click beside the popover closes it; the button that opened it closes it itself. The sheet has its backdrop. On the
  // click, the last thing a press sends: closing sooner moves focus and can scroll the button pressed out from under
  // the pointer.
  useEffect(() => {
    if (tablet) return;
    const onPointerDown = (event: PointerEvent) => {
      pressedInside.current = root.current!.contains(event.target as Node);
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element;
      if (pressedInside.current || root.current!.contains(target)) return;
      if (target.closest(`[data-testid="${QUICK_POLL_TEST_IDS.presenterAsk}"]`)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick);
    };
  }, [tablet, onClose]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    if (isField(event.target)) {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      presets.current!.focus();
      return;
    }
    // A held Enter clicks a button again and again: one start for one press.
    if (event.repeat && event.key === 'Enter') event.preventDefault();
    const picked = /^[1-8]$/.test(event.key) ? PRESETS[Number(event.key) - 1] : undefined;
    if (picked === undefined) return;
    event.preventDefault();
    if (!event.repeat) void ask(picked.preset);
  };

  const alert = error !== null && (
    <p
      data-testid={IDS.error}
      role="alert"
      className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
    >
      {error}
    </p>
  );
  const Root = tablet ? 'dialog' : 'div';

  return (
    <Root
      ref={(element: HTMLElement | null) => {
        root.current = element;
      }}
      data-testid={QUICK_POLL_TEST_IDS.menu}
      role="dialog"
      aria-label="Ask the room"
      tabIndex={-1}
      className={
        tablet ? `${SHEET} ${halfOpen ? 'max-h-(--fold-lower)' : 'max-h-[90dvh]'}` : POPOVER
      }
      onKeyDown={onKeyDown}
      // A dialog turns the window's keys off, so Esc on the sheet is heard here.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The backdrop's clicks are the dialog's own: everything in the sheet is inside the box below.
      onClick={(event) => {
        if (tablet && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="grid grid-cols-1 gap-2.5 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Ask the room</h2>
          {tablet && (
            <button
              type="button"
              data-testid={IDS.close}
              className="min-h-11 min-w-11 rounded-md bg-white/10 px-3 text-sm font-semibold"
              onClick={onClose}
            >
              Close
            </button>
          )}
        </div>
        <input
          data-testid={IDS.question}
          className={FIELD}
          aria-label="Question, optional"
          aria-invalid={about === 'question' || undefined}
          placeholder="Type a question, or just say it"
          maxLength={120}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        {(about === 'question' || about === undefined) && alert}
        <div
          ref={presets}
          data-testid={IDS.presets}
          role="group"
          aria-label="Answers, keys 1 to 8"
          tabIndex={-1}
          className="grid grid-cols-2 gap-1.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8ea5ff]"
        >
          {PRESETS.map(({ preset, name, hint }, position) => (
            <button
              key={preset}
              type="button"
              data-testid={askPresetTestId(preset)}
              aria-keyshortcuts={String(position + 1)}
              aria-disabled={busy || undefined}
              aria-describedby={isOpenPreset(preset) ? hideOffId : undefined}
              className={PRESET}
              onClick={(event) => {
                if (event.detail <= 1) void ask(preset);
              }}
            >
              <span className="min-w-0 wrap-anywhere">
                {name}
                <span className="block text-xs font-normal text-[#a3aec2] empty:hidden">
                  {preset === 'number' ? `${lowest || '0'} to ${highest || '100'}` : hint}
                </span>
              </span>
              <kbd
                aria-hidden="true"
                className="shrink-0 rounded border border-[#475569] px-1.5 font-mono text-xs text-[#a3aec2] pointer-coarse:hidden"
              >
                {position + 1}
              </kbd>
            </button>
          ))}
        </div>
        <fieldset className="grid min-w-0 gap-1.5 border-t border-[#1f2937] pt-2">
          <legend className="sr-only">Answers for A / B / C / D</legend>
          <span aria-hidden="true" className="text-xs text-[#a3aec2]">
            Answers for A / B / C / D, if you want words
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {LETTERS.map((letter, position) => (
              <input
                key={letter}
                data-testid={askOptionTestId(position)}
                className={FIELD}
                aria-label={`Answer ${letter}`}
                aria-invalid={about === 'options' || undefined}
                placeholder={letter}
                maxLength={60}
                value={options[position]}
                onChange={(event) =>
                  setOptions((all) =>
                    all.map((text, at) => (at === position ? event.target.value : text)),
                  )
                }
              />
            ))}
          </div>
          {about === 'options' && alert}
        </fieldset>
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="sr-only">Range for Number</legend>
          <span aria-hidden="true" className="text-xs text-[#a3aec2]">
            Range for Number
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              data-testid={IDS.lowest}
              className={FIELD}
              aria-label="Lowest"
              aria-invalid={about === 'lowest' || !isWhole(lowest) || undefined}
              inputMode="numeric"
              placeholder="0"
              value={lowest}
              onChange={(event) => setLowest(rangeText(event.target.value))}
              // An emptied field shows what is sent.
              onBlur={() => setLowest((text) => text || '0')}
            />
            <input
              data-testid={IDS.highest}
              className={FIELD}
              aria-label="Highest"
              aria-invalid={about === 'highest' || !isWhole(highest) || undefined}
              inputMode="numeric"
              placeholder="100"
              value={highest}
              onChange={(event) => setHighest(rangeText(event.target.value))}
              // An emptied field shows what is sent.
              onBlur={() => setHighest((text) => text || '100')}
            />
          </div>
          {notWhole && (
            <p
              data-testid={IDS.notWhole}
              role="alert"
              className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
            >
              Use whole numbers, 0 or more.
            </p>
          )}
          {range && alert}
        </fieldset>
        <div className="grid">
          <label className="flex min-h-8 items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input
              type="checkbox"
              data-testid={IDS.hide}
              className="size-4 accent-[#6d8cff]"
              aria-describedby={hideOffId}
              checked={hide}
              onChange={(event) => setHide(event.target.checked)}
            />
            Hide results until I close it
          </label>
          <p id={hideOffId} data-testid={IDS.hideOff} className="text-xs text-[#a3aec2]">
            Hide results is off for Word cloud and Short text: they show as they arrive.
          </p>
        </div>
      </div>
    </Root>
  );
}

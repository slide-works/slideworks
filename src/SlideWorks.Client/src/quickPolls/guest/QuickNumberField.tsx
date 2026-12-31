import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { readGuess } from '../../questions/guest/guess/readGuess';
import { scrollerOf } from '../../questions/guest/pad/screenRoom';
import type { QuestionDraft } from '../../questions/guest/questionAnswerSession';
import { guessHint } from '../../questions/guest/texts';
import { wholeNumber } from '../../questions/slides/texts';
import { QUICK_CARD_TEST_IDS } from './testIds';
import { quickNumberLabel, quickNumberRange } from './texts';

export type QuickNumberFieldProps = {
  lowest: number;
  highest: number;
  // The number to show as filled in.
  draft: QuestionDraft;
  locked: boolean;
  closed: boolean;
  onChange(draft: QuestionDraft): void;
  onSend(): void;
};

// Between the field and the keyboard, for its focus ring.
const CLEAR = 8;

// The card's foot, which takes the focus when the field gives it up, so the keyboard closes.
const footOf = (field: HTMLInputElement) =>
  field.closest('article')!.lastElementChild as HTMLElement;

// The box the card stands in, which gets room under it while a keyboard is up.
const roomOf = (field: Element) => field.closest('article')!.parentElement!;

// Brings the card's foot, with Send, into view, then the line under the field and the field. A keyboard takes the room
// under them, so the page goes on until the line, which may be the error, is above it.
function reveal(field: HTMLInputElement, line: HTMLElement) {
  const viewport = window.visualViewport;
  const scrolls = viewport !== null && !scrollerOf(field);
  // Most phones draw the keyboard over the page, which may end too soon to scroll the line above it.
  if (scrolls && viewport.scale === 1)
    roomOf(field).style.paddingBottom = `${Math.max(0, window.innerHeight - viewport.height)}px`;
  footOf(field).scrollIntoView({ block: 'nearest' });
  line.scrollIntoView({ block: 'nearest' });
  field.scrollIntoView({ block: 'nearest' });
  if (!scrolls) return;
  const hidden = line.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height;
  if (hidden > 0) window.scrollBy(0, hidden + CLEAR);
}

// The number of a quick poll: the guess card's field, read by its rules and held to its limits, over the range, which
// turns into the error.
export function QuickNumberField({
  lowest,
  highest,
  draft,
  locked,
  closed,
  onChange,
  onSend,
}: QuickNumberFieldProps) {
  const t = useT();
  const rangeId = useId();
  const marks = wholeNumber(t, 1234567);

  // The field holds what was typed. `drafts` are the ones known to go with that text, which tells them from an empty
  // draft that came from outside (Clear).
  const value = draft[0] ?? null;
  const [typed, setTyped] = useState<{
    text: string;
    value: number | null;
    wrong: boolean;
    drafts: readonly QuestionDraft[];
  }>({ text: '', value: null, wrong: false, drafts: [] });
  if (
    typed.value !== value ||
    (value === null && typed.text !== '' && !typed.drafts.includes(draft))
  )
    setTyped({ text: value === null ? '' : String(value), value, wrong: false, drafts: [] });
  const wrong = !locked && typed.wrong;

  const type = (text: string) => {
    if (locked) return;
    const read = readGuess(text, marks, lowest, highest);
    const next = [read.value];
    setTyped({ text, ...read, drafts: [draft, next] });
    onChange(next);
  };

  const [at, setAt] = useState<HTMLInputElement | null>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // The room goes once the keyboard has, not when the field is left: a tap on Send leaves it first, and the card must
  // not move under the finger.
  useEffect(() => {
    const viewport = window.visualViewport;
    const box = roomOf(line.current!);
    const closed = () => {
      if (window.innerHeight - viewport!.height < 1) box.style.paddingBottom = '';
    };
    viewport?.addEventListener('resize', closed);
    return () => {
      viewport?.removeEventListener('resize', closed);
      box.style.paddingBottom = '';
    };
  }, []);
  // Again when the line turns into the error, which can be taller.
  useEffect(() => {
    if (at === null) return;
    const again = () => void (at.readOnly || reveal(at, line.current!));
    again();
    const viewport = window.visualViewport;
    const resized = () => void (viewport!.scale === 1 && again());
    viewport?.addEventListener('resize', resized);
    return () => viewport?.removeEventListener('resize', resized);
  }, [at, wrong]);

  let under = quickNumberRange(t, lowest, highest);
  if (wrong) under = guessHint(t, lowest, highest);
  const named = !wrong && locked && value !== null;
  if (named) under = quickNumberLabel(t);

  return (
    <div className="grid justify-items-center gap-2 py-1 text-center">
      {/* The number's size follows this box, which is as wide as the field. */}
      <div className="@container w-full max-w-[13rem]">
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="send"
          autoComplete="off"
          dir="ltr"
          data-testid={QUICK_CARD_TEST_IDS.input}
          aria-label={quickNumberLabel(t)}
          // The line says the field's own name once the number is sent, which is not said twice.
          aria-describedby={named ? undefined : rangeId}
          aria-invalid={wrong}
          aria-disabled={locked}
          readOnly={locked}
          placeholder={closed ? '–' : undefined}
          value={typed.text}
          onChange={(event) => type(event.target.value)}
          onFocus={(event) => setAt(event.currentTarget)}
          onBlur={() => setAt(null)}
          onKeyDown={({ key, nativeEvent, currentTarget }) => {
            // keyCode 229 is an input method's own Enter in Safari, which ends the composition first.
            const composing = nativeEvent.isComposing || nativeEvent.keyCode === 229;
            if (key !== 'Enter' || composing || locked || value === null) return;
            // As Send does: the keyboard closes, so what becomes of the number is in view.
            footOf(currentTarget).focus({ preventScroll: true });
            onSend();
          }}
          // Smaller for a long number, so ten digits are all in view.
          style={{
            fontSize: `min(2.25rem, ${Math.floor(120 / Math.max(typed.text.length, 1))}cqw)`,
          }}
          className="h-[4.75rem] w-full scroll-my-2 rounded-[14px] border-2 border-(--sw-accent) bg-white px-2 text-center font-head font-extrabold text-[#111827] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) aria-disabled:border-(--sw-grid) aria-invalid:border-[#dc2626] forced-colors:aria-invalid:border-dashed"
        />
      </div>
      {/* The same box as an error and not, so nothing moves when it turns into one. */}
      <p
        ref={line}
        id={rangeId}
        data-testid={QUICK_CARD_TEST_IDS.range}
        className={`scroll-mb-36 rounded-lg px-2.5 py-1 text-[0.8125rem] leading-snug ${wrong ? 'bg-(--sw-bad-soft) text-(--sw-bad-ink)' : 'text-(--sw-muted)'}`}
      >
        {under}
      </p>
      {/* Only the error is announced, from a region that is always there. */}
      <p aria-live="polite" className="sr-only">
        {wrong ? under : ''}
      </p>
    </div>
  );
}

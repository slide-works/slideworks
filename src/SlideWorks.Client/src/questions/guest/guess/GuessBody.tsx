import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { useT } from '../../../i18n/useT';
import { wholeNumber } from '../../slides/texts';
import type { GuessAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { scrollerOf } from '../pad/screenRoom';
import type { QuestionDraft } from '../questionAnswerSession';
import { guessFieldLabel, guessHint, guessShown, realNumberIs } from '../texts';
import { readGuess } from './readGuess';
import { GUESS_INPUT_TEST_IDS as IDS } from './testIds';

// A font size at which a number this long fits in its box on one line, up to `most`.
const fitting = (number: string, most: string) =>
  `min(${most}, ${Math.floor(130 / Math.max(number.length, 1))}cqw)`;

// Between the field and the keyboard, for its focus ring.
const CLEAR = 8;

// Brings Send into view and then the field, so the field wins where large text leaves no room for both. The card's foot,
// with Send, is the last thing in the card.
function reveal(field: HTMLInputElement) {
  field.closest('article')?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  field.scrollIntoView({ block: 'nearest' });
  // Most phones draw the keyboard over the page, which scrollIntoView doesn't know. In two panes the card scrolls in its
  // own box, and is left as it is.
  const viewport = window.visualViewport;
  if (!viewport || scrollerOf(field)) return;
  const hidden = field.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height;
  if (hidden > 0) window.scrollBy(0, hidden + CLEAR);
}

// A guess on a guest's phone: one large number field over its range, and once the real number is shown, that number and
// how close the guest was.
export function GuessBody({
  ask,
  draft,
  onChange,
  locked,
  sent,
  answer,
  guess,
}: QuestionBodyProps<GuessAsk>) {
  const t = useT();
  const { lowest, highest } = ask;
  const rangeId = useId();
  // What tells this language's grouping mark.
  const marks = wholeNumber(t, 1234567);

  // The field holds what was typed, and whether that can be sent, as it was read then: a switch of language afterwards
  // changes neither what the draft holds nor what is said about the text. `drafts` are the ones known to go with the
  // text, which tells them from an empty draft that came from outside (Clear): the one on screen when it was typed,
  // which stays where the values didn't change, and the one it gave to onChange.
  const value = draft[0] ?? null;
  const [typed, setTyped] = useState<{
    text: string;
    value: number | null;
    wrong: boolean;
    drafts: readonly QuestionDraft[];
  }>({ text: '', value: null, wrong: false, drafts: [] });
  // A draft from outside (a saved answer, Clear) takes the text's place.
  if (
    typed.value !== value ||
    (value === null && typed.text !== '' && !typed.drafts.includes(draft))
  ) {
    const text = value === null ? '' : String(value);
    setTyped({ text, value, wrong: false, drafts: [] });
  }
  const wrong = !locked && typed.wrong;

  const type = (text: string) => {
    if (locked) return;
    const read = readGuess(text, marks, lowest, highest);
    const next = [read.value];
    setTyped({ text, ...read, drafts: [draft, next] });
    onChange(next);
  };

  // A keyboard that opens takes room from the screen after the field has the focus, so it is brought into view then too.
  const [at, setAt] = useState<HTMLInputElement | null>(null);
  useEffect(() => {
    if (at === null) return;
    // A locked field opens no keyboard.
    const again = () => void (at.readOnly || reveal(at));
    again();
    const viewport = window.visualViewport;
    // A pinch zoom resizes it too, and a guest who zooms in elsewhere is left there.
    const resized = () => void (viewport!.scale === 1 && again());
    viewport?.addEventListener('resize', resized);
    return () => viewport?.removeEventListener('resize', resized);
  }, [at]);

  // Showing the real number takes the field away, and hiding it takes the number away: the focus stays in the input
  // instead of falling to the page.
  const box = useRef<HTMLDivElement>(null);
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    box.current!.focus({ preventScroll: true });
  });
  const onBlur = ({ target }: FocusEvent) => {
    setAt(null);
    queueMicrotask(() => {
      if (target.isConnected && focused.current === target) focused.current = null;
    });
  };

  // Only an answer that counts is "You said": a number typed and never sent is not.
  const mine = sent ? value : null;

  return (
    <div
      ref={box}
      tabIndex={-1}
      onFocus={(event) => (focused.current = event.target)}
      onBlur={onBlur}
      data-testid={IDS.input}
      className="@container grid justify-items-center gap-2 py-1 text-center outline-none"
    >
      {answer === null && (
        <>
          <input
            type="text"
            inputMode="numeric"
            enterKeyHint="send"
            autoComplete="off"
            dir="ltr"
            data-testid={IDS.field}
            aria-label={guessFieldLabel(t)}
            aria-describedby={rangeId}
            aria-invalid={wrong}
            aria-disabled={locked}
            readOnly={locked}
            value={typed.text}
            onChange={(event) => type(event.target.value)}
            onFocus={(event) => setAt(event.currentTarget)}
            // Smaller for a long number, so ten digits are all in view.
            style={{ fontSize: fitting(typed.text, '2.5rem') }}
            className="h-[4.5rem] w-full max-w-[13rem] scroll-my-2 rounded-[14px] border-2 border-(--sw-accent) bg-white px-2 text-center font-head font-extrabold text-[#111827] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) aria-disabled:border-(--sw-grid) aria-disabled:text-(--sw-muted) aria-invalid:border-[#dc2626] forced-colors:aria-invalid:border-dashed"
          />
          {/* The same box as an error and not, so nothing moves when it turns into one. */}
          <p
            id={rangeId}
            data-testid={IDS.range}
            className={`rounded-lg px-2.5 py-1 text-[0.8125rem] leading-snug ${wrong ? 'bg-(--sw-bad-soft) text-(--sw-bad-ink)' : 'text-(--sw-muted)'}`}
          >
            {guessHint(t, lowest, highest)}
          </p>
        </>
      )}
      {/* Always there, so a screen reader is told what appears in it. Not atomic: the standing that comes a moment later
          changes the sentence, and the number isn't said again. Out of the flow while empty, so it takes no gap. */}
      <div
        role="status"
        aria-atomic="false"
        data-testid={IDS.status}
        className="grid w-full justify-items-center gap-2 empty:absolute"
      >
        {answer !== null && (
          <>
            <p className="text-[0.84rem] text-(--sw-muted)">{realNumberIs(t)}</p>
            <p
              data-testid={IDS.answer}
              style={{ fontSize: fitting(wholeNumber(t, answer), '2.75rem') }}
              className="max-w-full font-head leading-tight font-extrabold text-(--sw-good-ink) tabular-nums"
            >
              {wholeNumber(t, answer)}
            </p>
            {mine !== null && (
              <p data-testid={IDS.said} className="text-[0.84rem] leading-snug">
                {guessShown(t, mine, Math.abs(mine - answer), guess ?? undefined)}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

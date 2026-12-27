import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../../api/client';
import { useT } from '../../../i18n/useT';
import { useFocusHandOn } from '../question/useFocusHandOn';
import type { QuizNameResult } from '../quizSession';
import {
  changeMyName,
  nameBoxLabel,
  nameHint,
  pickNameHeading,
  playAs,
  playingAs,
  playingAsLead,
  quizName,
  quizRefusal,
  sending,
  startsWhenReady,
  suggestAnother,
  unreachable,
} from '../texts';
import { BOX, GHOST, HEADING, HINT, KICKER, LINK, PRIMARY, REFUSAL } from './looks';
import { QUIZ_NAME_TEST_IDS as IDS } from './testIds';
import { withName } from './withName';

export type QuizNameProps = {
  presenter: string;
  // The guest's name, or null while they have none: then the box is shown.
  name: string | null;
  // The guest asked to change their name: the box is shown.
  editing: boolean;
  // What is in the box, or null while nothing has been typed or filled in. Held outside, so it survives a new state and a
  // language change. Report a suggestion filled into the box too: it is taken if the quiz starts with it there.
  draft: string | null;
  // False while the connection is away: a name being saved waits, and is sent again.
  online: boolean;
  onDraft(draft: string): void;
  onSuggest(): Promise<string>;
  onSave(name: string): Promise<QuizNameResult>;
  onChange(): void;
  // Leaves the box, keeping the name.
  onBack(): void;
};

// Why the last try didn't work. `code` is null when the phone couldn't reach the talk; `taken` comes with name_taken.
// `attempt` tells one refusal from the next, so the same words are read out again.
type Refused = {
  code: string | null;
  taken: { name: string; suggestion: string } | null;
  attempt: number;
};

// The name box on a guest's phone, and "You're playing as" once they have a name.
export function QuizName({
  presenter,
  name,
  editing,
  draft,
  online,
  onDraft,
  onSuggest,
  onSave,
  onChange,
  onBack,
}: QuizNameProps) {
  const t = useT();
  const hintId = useId();
  const refusalId = useId();
  const [refused, setRefused] = useState<Refused | null>(null);
  const [saving, setSaving] = useState(false);
  // Read out: the name a suggestion put in the box, or the one just saved.
  const [said, setSaid] = useState<{ kind: 'suggested' | 'saved'; name: string } | null>(null);
  // Set at once, so a second tap in the same moment finds it.
  const busy = useRef(false);
  const attempts = useRef(0);
  // Counts what has happened to the box since it was opened: typing, a name filled in, Back, and the box going. A reply
  // to a request sent before the last of these says nothing about what is there now.
  const edits = useRef(0);
  useEffect(() => () => void (edits.current += 1), []);
  // The quiz takes the card while the guest is in the box: the focus goes to the question.
  const root = useRef<HTMLDivElement>(null);
  useFocusHandOn(root);
  const refusal = useRef<HTMLParagraphElement>(null);
  const change = useRef<HTMLButtonElement>(null);

  const asking = editing || name === null;
  const value = draft ?? name ?? '';
  const taken = refused?.code === 'name_taken' ? refused.taken : null;
  const offered = (taken?.suggestion ?? value).trim();

  // A new guest's box is filled with a free name. If none can be had, it stays empty for them to type in.
  const unfilled = name === null && draft === null;
  useEffect(() => {
    if (!unfilled) return;
    let wanted = true;
    onSuggest().then(
      (suggestion) => {
        if (wanted) onDraft(suggestion);
      },
      () => {},
    );
    return () => {
      wanted = false;
    };
  }, [unfilled, onSuggest, onDraft]);

  // The box goes once the name is kept: the focus it held moves to "Change my name".
  const asked = useRef(asking);
  useLayoutEffect(() => {
    if (asked.current && !asking && document.activeElement === document.body)
      change.current?.focus();
    asked.current = asking;
  }, [asking]);

  // A keyboard can leave room for little more than the box, and a refusal under it would go unseen.
  const attempt = refused?.attempt;
  useEffect(() => {
    if (attempt !== undefined) refusal.current?.scrollIntoView({ block: 'nearest' });
  }, [attempt]);

  function fill(filled: string) {
    edits.current += 1;
    onDraft(filled);
  }

  function refuse(code: string | null, pair: Refused['taken'] = null) {
    attempts.current += 1;
    setRefused({ code, taken: pair, attempt: attempts.current });
  }

  // Kept as typed, however long: cutting it would lose the end of a word still being composed, and the server says
  // what is too long.
  function type(typed: string) {
    setRefused(null);
    fill(typed);
  }

  async function play(event: FormEvent) {
    event.preventDefault();
    if (busy.current || offered === '') return;
    busy.current = true;
    setSaving(true);
    setRefused(null);
    // The box holds what was sent: that is what is taken if the quiz starts meanwhile.
    if (taken) fill(offered);
    const at = edits.current;
    const result = await onSave(offered);
    busy.current = false;
    setSaving(false);
    if (result.type === 'saved') setSaid({ kind: 'saved', name: offered });
    else if (edits.current === at)
      refuse(
        result.code,
        result.suggestion === null ? null : { name: offered, suggestion: result.suggestion },
      );
  }

  function back() {
    edits.current += 1;
    // A refusal is about what was in the box.
    setRefused(null);
    onBack();
  }

  async function suggest() {
    const at = edits.current;
    try {
      const suggestion = await onSuggest();
      if (edits.current !== at) return;
      setRefused(null);
      fill(suggestion);
      setSaid({ kind: 'suggested', name: suggestion });
    } catch (error) {
      if (edits.current === at) refuse(error instanceof ApiError ? error.message : null);
    }
  }

  let announced = '';
  if (said?.kind === 'saved' && !asking) announced = playingAs(t, name!);
  if (said?.kind === 'suggested' && asking) announced = said.name;

  return (
    <div
      ref={root}
      data-testid={IDS.root}
      data-name={name ?? undefined}
      className="flex flex-1 flex-col gap-[0.5625rem]"
    >
      <p data-testid={IDS.kicker} className={KICKER}>
        {quizName(t)}
      </p>
      {asking ? (
        <form onSubmit={play} className="flex flex-col gap-[0.5625rem]">
          <h2 data-testid={IDS.heading} className={HEADING}>
            {pickNameHeading(t)}
          </h2>
          <input
            type="text"
            data-testid={IDS.box}
            aria-label={nameBoxLabel(t)}
            aria-describedby={refused ? `${refusalId} ${hintId}` : hintId}
            aria-invalid={refused ? true : undefined}
            // Only when the guest asked for the box: a keyboard that opens by itself hides the card.
            autoFocus={editing}
            autoComplete="off"
            // A name is no dictionary word: a phone mustn't correct it as Go is pressed.
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="go"
            dir="auto"
            value={value}
            onChange={(event) => type(event.target.value)}
            className={BOX}
          />
          {refused && (
            <p
              ref={refusal}
              key={refused.attempt}
              id={refusalId}
              role="alert"
              data-testid={IDS.refusal}
              // Clear of the foot that sticks over the card's end.
              className={`${REFUSAL} scroll-mb-16`}
            >
              {refused.code === null
                ? unreachable(t)
                : quizRefusal(t, 'name', refused.code, refused.taken)}
            </p>
          )}
          <p id={hintId} data-testid={IDS.hint} className={HINT}>
            {nameHint(t, presenter)}
          </p>
          <button type="button" data-testid={IDS.suggest} onClick={suggest} className={LINK}>
            {suggestAnother(t)}
          </button>
          {/* Stays in view under a slide or a keyboard, so the suggested name is one tap. With large text on a short screen
              it would hide the box, so there it scrolls with the card, as a question's foot does. */}
          <div className="bottom-0 grid gap-1 bg-white py-1 [@media(min-height:34rem)]:sticky">
            {saving && !online && (
              <p role="status" className={HINT}>
                {sending(t)}
              </p>
            )}
            {/* Not `disabled`, which would drop the focus of the button just pressed. */}
            <button
              type="submit"
              data-testid={IDS.play}
              aria-disabled={saving || offered === ''}
              className={PRIMARY}
            >
              {withName((mark) => playAs(t, mark), <bdi>{offered || '…'}</bdi>)}
            </button>
          </div>
          {name !== null && (
            <button type="button" data-testid={IDS.back} onClick={back} className={GHOST}>
              {t('Back')}
            </button>
          )}
        </form>
      ) : (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-2 text-center text-[0.84375rem] text-(--sw-muted)">
            <p data-testid={IDS.playingAs}>{playingAsLead(t)}</p>
            <p
              dir="auto"
              data-testid={IDS.named}
              className="font-head max-w-full text-[1.875rem] leading-tight font-extrabold text-(--sw-accent-dark)"
            >
              {name}
            </p>
            <p data-testid={IDS.startsWhen}>{startsWhenReady(t, presenter)}</p>
          </div>
          <button
            ref={change}
            type="button"
            data-testid={IDS.change}
            onClick={onChange}
            className={GHOST}
          >
            {changeMyName(t)}
          </button>
        </>
      )}
      <p aria-live="polite" data-testid={IDS.announce} className="sr-only">
        {announced}
      </p>
    </div>
  );
}

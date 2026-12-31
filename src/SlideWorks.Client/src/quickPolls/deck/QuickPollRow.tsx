import { useEffect, useId, useRef, useState } from 'react';
import { saveQuickPoll } from '../api';
import { quickPollFailed } from '../messages';
import { presetName } from '../presenter/presets';
import type { QuickPollItem, QuickPreset } from '../types';
import { QuickPollSlideForm } from './QuickPollSlideForm';
import { QUICK_DECK_TEST_IDS as IDS } from './testIds';

// The two open presets are not among the presenter window's, which `presetName` reads.
const nameOf = (preset: QuickPreset) =>
  preset === 'cloud' ? 'Word cloud' : preset === 'text' ? 'Short text' : presetName(preset);

// One quick poll of the last talk: what was asked, how it came out, and Save as slide or where that stands.
export function QuickPollRow({
  deckId,
  poll,
  onSaved,
  onRefused,
}: {
  deckId: string;
  poll: QuickPollItem;
  onSaved(saved: QuickPollItem): void;
  // The list may be out of date: a refusal can mean the poll changed on another screen.
  onRefused(): void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set at once, so a second press before the next draw sends nothing.
  const sending = useRef(false);
  const row = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // Where focus goes once the control that had it has gone, unless the person has moved on to something else.
  const focusNext = useRef<'status' | 'button' | null>(null);
  const questionId = useId();

  useEffect(() => {
    const next = focusNext.current;
    const element = next === 'status' ? status.current : next === 'button' ? button.current : null;
    if (element === null) return;
    focusNext.current = null;
    const active = document.activeElement;
    if (active === document.body || row.current!.contains(active)) element.focus();
  }, [asking, poll.saved]);

  const save = async (question?: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveQuickPoll(deckId, poll.id, question);
      focusNext.current = 'status';
      setAsking(false);
      onSaved(saved);
    } catch (failure) {
      setError(quickPollFailed(failure));
      // The read that follows can show the poll saved, which takes the button away.
      focusNext.current = 'status';
      onRefused();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  // Saved on another screen while the form was open: there is nothing left to ask.
  const open = asking && poll.saved === 'none';

  return (
    <li
      ref={row}
      data-testid={IDS.row}
      className="grid min-w-0 grid-cols-1 gap-1.5 border-t border-edge pt-3"
    >
      <p
        id={questionId}
        data-testid={IDS.question}
        className={`wrap-anywhere ${poll.question === '' ? 'text-ink-muted' : 'font-semibold'}`}
      >
        {poll.question === '' ? 'No question typed' : poll.question}
      </p>
      <p data-testid={IDS.details} className="text-ink-muted wrap-anywhere">
        {nameOf(poll.preset)} · asked on slide {poll.askedOn} ·{' '}
        {/* A short text's summary is its number of answers, so it isn't said twice. */}
        {poll.preset !== 'text' &&
          `${poll.answered} ${poll.answered === 1 ? 'answer' : 'answers'} · `}
        {poll.summary}
      </p>
      {poll.saved !== 'none' ? (
        <p
          ref={status}
          data-testid={IDS.saved}
          tabIndex={-1}
          className="rounded-sm font-semibold text-ok focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {poll.saved === 'waiting' ? (
            'Added when the talk ends'
          ) : (
            <>
              <span aria-hidden="true">✓ </span>Now slide {poll.savedSlide}
            </>
          )}
        </p>
      ) : open ? (
        <QuickPollSlideForm
          askedOn={poll.askedOn}
          busy={busy}
          error={error}
          onSave={(question) => void save(question)}
          onCancel={() => {
            focusNext.current = 'button';
            setAsking(false);
            setError(null);
          }}
        />
      ) : (
        <button
          ref={button}
          type="button"
          data-testid={IDS.save}
          aria-describedby={questionId}
          aria-disabled={busy || undefined}
          className="btn-ghost tap justify-self-start"
          onClick={(event) => {
            if (event.detail > 1) return;
            if (poll.question === '') setAsking(true);
            else void save();
          }}
        >
          Save as slide
        </button>
      )}
      {error !== null && !open && poll.saved === 'none' && (
        <p data-testid={IDS.saveError} role="alert" className="text-bad">
          {error}
        </p>
      )}
    </li>
  );
}

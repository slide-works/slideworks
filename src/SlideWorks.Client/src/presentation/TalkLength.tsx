import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ApiError, api } from '../api/client';
import { ModalDialog } from '../components/sharing/ModalDialog';

const MIN = 1;
const MAX = 600;
const OUT_OF_RANGE = `Enter a whole number from ${MIN} to ${MAX}.`;

type Props = {
  deckId: string;
  // The saved talk length, or null without one.
  minutes: number | null;
  // What the button says, and its accessible name, which holds those words.
  text: string;
  name: string;
  className: string;
  onSaved?(): void;
};

// The button that shows the talk length, in the presenter window by the timer and on the deck page, and the dialog that
// sets or clears it through PUT /api/decks/{id}/talk-length. The new length reaches the page the way an agent's does.
export function TalkLength({ deckId, minutes, text, name, className, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="talk-length"
        aria-label={name}
        title={name}
        className={className}
        onClick={() => setOpen(true)}
      >
        {text}
      </button>
      {open && (
        <TalkLengthDialog
          deckId={deckId}
          minutes={minutes}
          onSaved={onSaved}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

// The page's own keys (Space, B, T, a slide number, Esc) must not reach past the dialog: they would move the talk, and
// Esc would be taken from the dialog. The dialog has handled its own keys by the time they get here.
const keepKeys = (event: KeyboardEvent) => event.stopPropagation();

function TalkLengthDialog({
  deckId,
  minutes,
  onSaved,
  onClose,
}: {
  deckId: string;
  minutes: number | null;
  onSaved?(): void;
  onClose(): void;
}) {
  const id = useId();
  const [value, setValue] = useState(minutes === null ? '' : String(minutes));
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // The buttons look off while a save is out but stay focusable, so focus never drops out of the dialog.
  const send = async (next: number | null) => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api.put<void>(`/api/decks/${encodeURIComponent(deckId)}/talk-length`, {
        minutes: next,
      });
    } catch (failure) {
      setPending(false);
      setError(
        failure instanceof ApiError && failure.status === 404
          ? "Couldn't save the talk length. You may not be able to change this deck any more."
          : "Couldn't save the talk length. Check your connection and try again.",
      );
      return;
    }
    onSaved?.();
    onClose();
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const next = Number(value);
    const valid = Number.isInteger(next) && next >= MIN && next <= MAX;
    setInvalid(!valid);
    if (valid) void send(next);
  };

  return (
    <div onKeyDown={keepKeys}>
      <ModalDialog
        labelledBy={`${id}-title`}
        describedBy={`${id}-about`}
        testId="talk-length-dialog"
        widthClassName="max-w-sm"
        onClose={onClose}
      >
        <form noValidate className="grid gap-3 p-5 text-left" onSubmit={save}>
          <h2 id={`${id}-title`} className="text-base font-bold text-ink">
            Talk length
          </h2>
          <p id={`${id}-about`} className="text-meta text-ink-muted">
            The presenter window and your phone count down from it.
          </p>
          <label className="grid gap-1 text-meta text-ink">
            Minutes
            <input
              type="number"
              data-testid="talk-length-minutes"
              className="field"
              min={MIN}
              max={MAX}
              step={1}
              autoFocus
              value={value}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-range` : undefined}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
          {invalid && (
            <p id={`${id}-range`} role="alert" className="text-meta text-bad">
              {OUT_OF_RANGE}
            </p>
          )}
          {error !== null && (
            <p role="alert" className="text-meta text-bad">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {minutes !== null && (
              <button
                type="button"
                data-testid="talk-length-clear"
                className="btn-ghost mr-auto"
                aria-disabled={pending}
                onClick={() => void send(null)}
              >
                Remove length
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              aria-disabled={pending}
              onClick={() => !pending && onClose()}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="talk-length-save"
              className="btn-primary"
              aria-disabled={pending}
            >
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import { ModalDialog } from '../../components/sharing/ModalDialog';

type DeleteDeckDialogProps = {
  id: string;
  title: string;
  // The caller's own decks inside: they go to Trash with this one.
  inside: readonly { id: string; title: string }[];
  // How many decks inside are other people's: they are taken out.
  others: number;
  // What the list came from. It is another object only once a new answer is shown.
  source: object;
  // The deck is no longer in the list, so there is nothing to delete.
  gone?: boolean;
  // Reads the list again; resolves once the read is over, whether or not it worked.
  reread(): Promise<void>;
  onDeleted(): void;
  onClose(): void;
};

// How long Delete stays off after the list changes, so that a press already on its way doesn't count.
const ARM_DELAY_MS = 1000;

// The server's words for a list it refuses.
const changedWords = (count: number) =>
  count === 0
    ? 'None of your decks are inside this one any more. Look again and confirm.'
    : `This deck holds ${count === 1 ? '1 deck, and it goes' : `${count} decks, and they go`} to Trash with it. Look at the list and confirm again.`;

// The titles of the decks that go together, scrolling so that the dialog's buttons stay in view.
export function DeckTitleList({ label, titles }: { label: string; titles: readonly string[] }) {
  return (
    <ul
      data-testid="deck-title-list"
      aria-label={label}
      tabIndex={0}
      className="max-h-[30dvh] list-disc overflow-y-auto rounded-panel border border-edge py-2 pr-3 pl-7 text-meta wrap-anywhere text-ink"
    >
      {titles.map((title, index) => (
        <li key={index}>{title}</li>
      ))}
    </ul>
  );
}

export function DeleteDeckDialog({
  id,
  title,
  inside,
  others,
  source,
  gone = false,
  reread,
  onDeleted,
  onClose,
}: DeleteDeckDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  // Why the last delete failed. A refusal about the list gives way to the words for the list now shown.
  const [error, setError] = useState<{ text: string; aboutList: boolean } | null>(null);
  // The list the server refused, and whether it is being read again.
  const [refused, setRefused] = useState<{ source: object; reading: boolean } | null>(null);
  const retry = useRef<HTMLButtonElement>(null);
  // The list on screen, by its ids: a new order alone isn't a change. Delete is off for a moment after one.
  const listed = inside
    .map((deck) => deck.id)
    .sort()
    .join();
  const [seen, setSeen] = useState({ listed, changes: 0, armed: true, noted: false });
  const errorMessage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The browser focuses the first thing that can take it, which is the list when there is one. This runs after the
  // modal has opened.
  useLayoutEffect(() => {
    cancel.current?.focus();
  }, []);

  // Once a delete is out the server judges what was sent, so a change is looked for when it has answered.
  if (!pending && seen.listed !== listed) {
    setSeen({ listed, changes: seen.changes + 1, armed: false, noted: true });
  }
  const arming = !seen.armed || seen.listed !== listed;

  // Focus leaves Delete, so that the new list takes a new, deliberate press.
  useEffect(() => {
    if (seen.changes === 0) return;
    errorMessage.current?.focus();
    const timer = setTimeout(() => setSeen((was) => ({ ...was, armed: true })), ARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [seen.changes]);

  // A delete that is out takes the deck from the list itself.
  const missing = gone && !pending;
  const changed = seen.noted ? changedWords(inside.length) : null;
  const reason = error && !(error.aboutList && changed) ? error.text : null;
  const lines = missing ? ['Deck not found'] : [reason, changed].filter((line) => line !== null);
  const message = lines.join(' ') || null;

  useEffect(() => {
    if (message !== null) errorMessage.current?.focus();
  }, [message]);

  // Nothing to confirm until the read is over and has brought a new list.
  const stale = refused !== null && (refused.reading || refused.source === source);
  const unread = stale && !refused.reading;

  useEffect(() => {
    if (unread) retry.current?.focus();
  }, [unread]);

  const readAgain = async (from: object) => {
    setRefused({ source: from, reading: true });
    await reread();
    if (mounted.current) setRefused({ source: from, reading: false });
  };

  const count = inside.length;
  const decks = count + 1;
  const confirmText = count === 0 ? 'Delete deck' : `Delete ${decks} decks`;

  const close = () => {
    if (!submitting.current) onClose();
  };

  const remove = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    setRefused(null);
    setSeen((was) => ({ ...was, noted: false }));
    try {
      await api.del<void>(`/api/decks/${encodeURIComponent(id)}`, {
        body: { confirmed: true, ...(count > 0 && { inside: inside.map((deck) => deck.id) }) },
      });
    } catch (failure) {
      if (!mounted.current) return;
      submitting.current = false;
      setPending(false);
      const aboutList = failure instanceof ApiError && failure.code === 'decksInsideChanged';
      setError({
        text:
          failure instanceof ApiError
            ? (failure.detail ?? failure.message)
            : "Couldn't delete this deck. Check your connection and try again.",
        aboutList,
      });
      if (aboutList) {
        await readAgain(source);
      }
      return;
    }
    // While the modal is open the page behind it is inert, and can't take the focus.
    content.current?.closest('dialog')?.close();
    onDeleted();
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      testId="deck-delete-dialog"
      widthClassName="max-w-md"
      onClose={close}
    >
      <div ref={content} className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold wrap-anywhere text-ink">
          {count === 0 ? (
            <>Delete &quot;{title}&quot;?</>
          ) : (
            `Delete “${title}” and the ${count === 1 ? 'deck' : `${count} decks`} inside it?`
          )}
        </h2>
        <div id={descriptionId} className="grid gap-2 text-meta text-ink-muted">
          <p>
            {count === 0
              ? 'This deck will move to Trash. It will be removed for everyone, and shared links will stop working. Only the owner can restore it from Trash.'
              : `${decks} decks will move to Trash. They will be removed for everyone, and shared links will stop working. Only the owner can restore them from Trash.`}
          </p>
          {others > 0 && (
            <p>
              {others === 1
                ? '1 deck inside belongs to someone else. It will be taken out, not deleted.'
                : `${others} decks inside belong to other people. They will be taken out, not deleted.`}
            </p>
          )}
        </div>
        {count > 0 && (
          <DeckTitleList
            label="Decks inside that will move to Trash"
            titles={inside.map((deck) => deck.title)}
          />
        )}
        {message !== null && (
          // A new element for each change, so that the same words are announced again.
          <div
            key={seen.changes}
            ref={errorMessage}
            role="alert"
            tabIndex={-1}
            className="grid gap-2 text-meta text-bad"
          >
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        {unread && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="text-meta text-bad">
              Couldn&apos;t read the list again.
            </p>
            <button
              ref={retry}
              type="button"
              className="btn-ghost"
              aria-label={`Try again to read the decks inside "${title}"`}
              onClick={() => {
                errorMessage.current?.focus();
                void readAgain(refused.source);
              }}
            >
              Try again
            </button>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-ghost"
            ref={cancel}
            data-testid="deck-delete-cancel"
            disabled={pending}
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="deck-delete-confirm"
            className="btn-danger"
            aria-label={
              count === 0
                ? `Delete deck "${title}"`
                : `${confirmText}: "${title}" and the decks inside it`
            }
            disabled={pending || stale || missing || arming}
            onClick={remove}
          >
            {pending ? 'Deleting…' : confirmText}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

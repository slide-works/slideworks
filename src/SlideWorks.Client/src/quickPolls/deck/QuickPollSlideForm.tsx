import { useEffect, useId, useRef, useState } from 'react';
import type { QuickPreset } from '../types';
import { QUICK_DECK_TEST_IDS as IDS } from './testIds';

// What the slide is, where it isn't a poll.
const SLIDE_NAMES: Partial<Record<QuickPreset, string>> = {
  cloud: 'word cloud',
  text: 'short text',
};

// Save as slide for a poll asked with no question, on the deck page: the slide needs one, so it is asked for first. It
// behaves as the presenter window's QuickPollSaveForm does, in the app's light look.
export function QuickPollSlideForm({
  preset,
  askedOn,
  busy,
  error,
  onSave,
  onCancel,
}: {
  preset: QuickPreset;
  askedOn: number;
  busy: boolean;
  // Why the last save failed.
  error: string | null;
  onSave(question: string): void;
  onCancel(): void;
}) {
  const [question, setQuestion] = useState('');
  const [blank, setBlank] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const messageId = useId();
  const message = blank ? 'Type the question this slide asks.' : error;
  useEffect(() => {
    field.current!.focus({ preventScroll: true });
    // The buttons under the field too.
    form.current!.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <form
      ref={form}
      data-testid={IDS.form}
      aria-label={`Save as a ${SLIDE_NAMES[preset] ?? 'poll'} slide`}
      noValidate
      className="grid gap-2 rounded-panel border border-edge bg-panel-2 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (question.trim() === '') {
          setBlank(true);
          field.current!.focus();
        } else onSave(question.trim());
      }}
      // The second click of a double click on the row's Save as slide lands here: it neither takes the focus from the
      // field nor presses anything.
      onMouseDown={(event) => {
        if (event.detail > 1 && event.target !== field.current) event.preventDefault();
      }}
      onKeyDown={(event) => {
        // An Esc that ends an IME composition is the input method's, not ours.
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onCancel();
      }}
    >
      <p id={hintId} className="text-ink-muted">
        It goes in after slide {askedOn}. The answers from this talk stay with the talk.
      </p>
      <label className="grid gap-1 font-semibold">
        Question
        <input
          ref={field}
          data-testid={IDS.input}
          className="field w-full min-w-0 font-normal"
          maxLength={120}
          placeholder="What did you ask?"
          required
          aria-invalid={blank || undefined}
          aria-describedby={message === null ? hintId : `${messageId} ${hintId}`}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
            setBlank(false);
          }}
        />
      </label>
      {message !== null && (
        <p
          // Its own element for each, so the other is announced afresh.
          key={blank ? 'blank' : 'error'}
          id={messageId}
          data-testid={blank ? IDS.blank : IDS.saveError}
          role="alert"
          className="text-bad wrap-anywhere"
        >
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-testid={IDS.confirm}
          aria-disabled={busy || undefined}
          className="btn-primary tap"
          onClick={(event) => {
            if (event.detail > 1) event.preventDefault();
          }}
        >
          Save as slide
        </button>
        <button
          type="button"
          data-testid={IDS.cancel}
          className="btn-ghost tap"
          onClick={(event) => {
            if (event.detail <= 1) onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

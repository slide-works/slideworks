import { useState, type FormEvent } from 'react';

export type FeedbackComposerProps = {
  placeholder: string;
  // The field's visible label. Without one, the placeholder names the field.
  label?: string;
  submitLabel: string;
  fieldTestId: string;
  submitTestId: string;
  onSubmit: (body: string) => void;
  // Kept in view at the foot of a scrolling list: on a short screen its button moves up beside the label.
  pinned?: boolean;
  // For a composer opened on demand: it takes the focus, and Cancel closes it.
  cancel?: { testId: string; onCancel: () => void };
};

function focusOnMount(field: HTMLTextAreaElement | null) {
  field?.focus();
}

// A text field and its submit button, reused for a slide's new feedback and a thread's reply: the only two places
// feedback text is typed (SW-2070). Submit is disabled while the trimmed text is empty; posting calls onSubmit with the
// trimmed body and clears the field.
export function FeedbackComposer({
  placeholder,
  label,
  submitLabel,
  fieldTestId,
  submitTestId,
  onSubmit,
  pinned = false,
  cancel,
}: FeedbackComposerProps) {
  const [body, setBody] = useState('');
  const trimmed = body.trim();
  const canSubmit = trimmed !== '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit(trimmed);
    setBody('');
  };

  return (
    <form onSubmit={submit} className="relative grid gap-2">
      <label className="grid gap-1.5 text-meta font-semibold text-ink">
        {label !== undefined && (
          <span className={pinned ? 'short:flex short:min-h-11 short:items-center' : undefined}>
            {label}
          </span>
        )}
        <textarea
          ref={cancel && focusOnMount}
          data-testid={fieldTestId}
          aria-label={label === undefined ? placeholder : undefined}
          placeholder={placeholder}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={2}
          className={`field w-full resize-none font-normal placeholder:text-ink-muted ${pinned ? 'short:h-11 short:placeholder:truncate' : ''}`}
        />
      </label>
      <div
        className={`flex flex-wrap gap-2 ${pinned ? 'short:absolute short:top-0 short:right-0' : ''}`}
      >
        <button
          type="submit"
          data-testid={submitTestId}
          disabled={!canSubmit}
          className="btn-primary px-3 py-1.5"
        >
          {submitLabel}
        </button>
        {cancel && (
          <button
            type="button"
            data-testid={cancel.testId}
            onClick={cancel.onCancel}
            className="btn-ghost"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

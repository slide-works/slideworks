import { useEffect, useRef, useState } from 'react';
import { QUICK_PANEL_TEST_IDS as IDS } from './testIds';

const BUTTON =
  'min-h-9 rounded-md px-3 text-sm font-semibold pointer-coarse:min-h-11 pointer-coarse:min-w-11 forced-colors:border-2 forced-colors:border-[ButtonText] focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-disabled:opacity-60';

// Save as slide on a poll asked with no question: the slide needs one, so it is asked for first.
export function QuickPollSaveForm({
  busy,
  onSave,
  onCancel,
}: {
  busy: boolean;
  onSave(question: string): void;
  onCancel(): void;
}) {
  const [question, setQuestion] = useState('');
  const [blank, setBlank] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current!.focus({ preventScroll: true });
    // The buttons under the field too: it opens at the foot of the panel.
    form.current!.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <form
      ref={form}
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (question.trim() === '') setBlank(true);
        else if (!busy) onSave(question.trim());
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onCancel();
      }}
    >
      <label className="grid gap-1 text-sm">
        Type the question this slide asks
        <input
          ref={field}
          data-testid={IDS.saveQuestion}
          className="min-h-9 w-full min-w-0 rounded-md border border-[#475569] bg-[#0a0e16] px-2.5 py-1.5 text-[#f1f5f9] pointer-coarse:min-h-11 pointer-coarse:text-base focus-visible:outline-2 focus-visible:outline-[#8ea5ff]"
          maxLength={120}
          required
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
            setBlank(false);
          }}
        />
      </label>
      {blank && (
        <p data-testid={IDS.saveBlank} role="alert" className="text-sm text-[#fca5a5]">
          Type a question: spaces alone don't count.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-testid={IDS.saveConfirm}
          aria-disabled={busy || undefined}
          className={`${BUTTON} bg-[#2f5bea] text-white hover:bg-[#3d68f0]`}
        >
          Save as slide
        </button>
        <button
          type="button"
          data-testid={IDS.saveCancel}
          className={`${BUTTON} bg-white/10 hover:bg-white/15`}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

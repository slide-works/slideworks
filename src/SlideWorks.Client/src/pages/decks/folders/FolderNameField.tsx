import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { failureWords } from '../useLibrary';

type FolderNameFieldProps = {
  label: string;
  placeholder?: string;
  initial?: string;
  // Takes the focus, with the name selected, as it appears.
  focused?: boolean;
  // Something else is being changed: the field waits.
  busy?: boolean;
  // Rejects with the server's refusal, which is shown under the field and leaves what was typed.
  save(name: string): Promise<void>;
  // Esc. Without it, Esc is left to whatever holds the field.
  onCancel?(): void;
};

// One folder name, saved by Enter.
export function FolderNameField({
  label,
  placeholder,
  initial = '',
  focused,
  busy,
  save,
  onCancel,
}: FolderNameFieldProps) {
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // State is a render behind a second Enter in the same event.
  const out = useRef(false);
  const failureId = useId();

  useEffect(() => {
    if (focused) input.current?.select();
  }, [focused]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (out.current || busy) return;
    out.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await save(name);
      setName(initial);
    } catch (refused) {
      setFailure(failureWords(refused));
    }
    out.current = false;
    setSaving(false);
  };

  return (
    <form className="grid min-w-0 gap-1" onSubmit={(event) => void submit(event)}>
      <input
        ref={input}
        type="text"
        className="field w-full min-w-0 pointer-coarse:min-h-11"
        aria-label={label}
        aria-invalid={failure !== null}
        aria-describedby={failure === null ? undefined : failureId}
        placeholder={placeholder}
        data-testid="folder-name"
        value={name}
        readOnly={saving || busy}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !onCancel) return;
          event.preventDefault();
          onCancel();
        }}
      />
      {failure !== null && (
        <p id={failureId} role="alert" className="text-meta wrap-anywhere text-bad">
          {failure}
        </p>
      )}
    </form>
  );
}

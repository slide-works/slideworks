import { useId, type KeyboardEvent, type RefObject } from 'react';

export const FULL_EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

type PeopleFieldProps = {
  noun: string;
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  errorId?: string;
  // Set when a team directory is: the field then finds teams by name as well.
  teams?: {
    // The open suggestion list and its active option; absent while it is closed.
    listId?: string;
    activeId?: string;
    onKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
    onReopen(): void;
  };
  onChange(text: string): void;
  onAdd(): void;
};

// One input and an Add button. It never suggests a person (D32): an address that isn't full only shows the same
// hint, whether or not an account matches it. With a team directory it is also a combobox over team names.
export function PeopleField({
  noun,
  value,
  inputRef,
  errorId,
  teams,
  onChange,
  onAdd,
}: PeopleFieldProps) {
  const hintId = useId();
  // With teams to search, text without an @ is a team's name and not part of an email.
  const partial =
    value.trim() !== '' && !FULL_EMAIL.test(value.trim()) && (!teams || value.includes('@'));
  const label = teams
    ? 'Add a team by name, or a person by their full email'
    : 'Add someone by their full email';

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    teams?.onKeyDown(event);
    if (event.key !== 'Enter') return;
    event.preventDefault();
    onAdd();
  };

  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          inputMode={teams ? 'text' : 'email'}
          role={teams ? 'combobox' : undefined}
          aria-expanded={teams ? teams.listId !== undefined : undefined}
          aria-autocomplete={teams ? 'list' : undefined}
          aria-controls={teams?.listId}
          aria-activedescendant={teams?.activeId}
          autoComplete="off"
          data-testid="sharing-email-input"
          aria-label={label}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={
            [partial ? hintId : null, errorId].filter(Boolean).join(' ') || undefined
          }
          placeholder={teams ? 'Team name or full email' : label}
          className="min-w-0 flex-1 rounded-md border border-edge-strong bg-panel px-2.5 py-1.5 text-meta text-ink placeholder:text-ink-faint aria-invalid:border-bad"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={teams?.onReopen}
          onClick={teams?.onReopen}
        />
        <button
          type="button"
          data-testid="sharing-add-person"
          className="btn-ghost"
          onClick={onAdd}
        >
          Add
        </button>
      </div>
      {partial && (
        <p
          id={hintId}
          role="status"
          data-testid="sharing-email-hint"
          className="text-meta text-ink-muted"
        >
          Type their full email to share this {noun} with them.
        </p>
      )}
    </div>
  );
}

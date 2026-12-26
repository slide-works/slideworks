import { useState } from 'react';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookInput } from '../types';
import { MISSING_TEXT } from './formProblems';
import {
  INPUT_LIMIT,
  INPUT_LIMITS_TEXT,
  INPUT_NAME_LIMIT,
  INPUT_NAME_TEXT,
  badInputRows,
} from './promptStarter';

export type InputsTableProps = {
  inputs: PlaybookInput[];
  readOnly: boolean;
  // After a save that sent nothing: mark every empty name and description.
  showMissing?: boolean;
  onChange(next: PlaybookInput[]): void;
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';
// From 640 px the inputs are a table: one row each, under one row of headings.
const COLUMNS = 'sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_4.5rem_minmax(0,1fr)_2.5rem] sm:gap-2';
const CELL_LABEL = `${LABEL} sm:sr-only`;

// The inputs table of the form: name, description, required, example; up to 25 rows (D2). Text only (D6).
export function InputsTable({ inputs, readOnly, showMissing = false, onChange }: InputsTableProps) {
  const set = (index: number, patch: Partial<PlaybookInput>) =>
    onChange(inputs.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const add = () =>
    onChange([...inputs, { name: '', description: '', required: true, example: '' }]);
  const badRows = badInputRows(inputs);
  // On a phone a filled input shows as its name, and opens on a tap.
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set());
  const open = (index: number) => setOpened((rows) => new Set(rows).add(index));
  const toggle = (index: number) =>
    setOpened((rows) => {
      const next = new Set(rows);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  const remove = (index: number) => {
    setOpened(new Set());
    onChange(inputs.filter((_, i) => i !== index));
  };

  return (
    <section
      data-testid={PLAYBOOKS_TEST_IDS.inputsTable}
      data-read-only={readOnly}
      className="grid grid-cols-1 gap-2"
    >
      <h2 className="text-base font-bold text-ink">
        Inputs{' '}
        <span className="text-meta font-normal text-ink-muted">
          {inputs.length} / {INPUT_LIMIT}
        </span>
      </h2>
      <p className="text-meta text-ink-muted">
        What the agent must know before it starts. Text only; refer to each by its name in the
        prompt.
      </p>
      {inputs.length > 0 && (
        <div aria-hidden className={`hidden sm:grid ${COLUMNS}`}>
          {['Name', 'Description', 'Required', 'Example'].map((heading) => (
            <span key={heading} className={LABEL}>
              {heading}
            </span>
          ))}
        </div>
      )}
      {inputs.length > 0 && (
        <ul className="grid grid-cols-1 gap-2">
          {inputs.map((row, index) => {
            const bad = badRows.includes(index);
            const n = index + 1;
            const noName = showMissing && row.name === '';
            const noDescription = showMissing && row.description.trim() === '';
            const nameNote = `playbook-input-${n}-name-missing`;
            const descriptionNote = `playbook-input-${n}-description-missing`;
            const folded =
              !opened.has(index) && !bad && row.name !== '' && row.description.trim() !== '';
            return (
              <li
                key={index}
                className="grid grid-cols-1 gap-2 max-sm:rounded-panel max-sm:border max-sm:border-edge max-sm:p-3"
              >
                <button
                  type="button"
                  aria-expanded={!folded}
                  aria-label={row.name ? `Show input ${n}: ${row.name}` : `Show input ${n}`}
                  className="flex min-h-11 items-center justify-between text-left font-mono text-meta wrap-anywhere text-ink sm:hidden"
                  onClick={() => toggle(index)}
                >
                  {row.name || `Input ${n}`}
                  <span aria-hidden>{folded ? '▸' : '▾'}</span>
                </button>
                {/* Typing in a row keeps it open; the fold button's own focus must not open it before its click. */}
                <div
                  onFocus={() => open(index)}
                  className={`grid items-start gap-2 ${COLUMNS} ${folded ? 'max-sm:hidden' : ''}`}
                >
                  <label className="grid grid-cols-1 gap-1">
                    <span className={CELL_LABEL}>Name</span>
                    <input
                      className="field"
                      aria-label={`Input ${n} name`}
                      data-testid={PLAYBOOKS_TEST_IDS.inputName(n)}
                      aria-invalid={bad || noName}
                      aria-describedby={noName ? nameNote : undefined}
                      maxLength={INPUT_NAME_LIMIT}
                      value={row.name}
                      readOnly={readOnly}
                      onChange={(event) => set(index, { name: event.target.value })}
                    />
                    {noName && (
                      <span id={nameNote} className="text-meta text-bad">
                        {MISSING_TEXT}
                      </span>
                    )}
                  </label>
                  <label className="grid grid-cols-1 gap-1">
                    <span className={CELL_LABEL}>Description</span>
                    <input
                      className="field"
                      aria-label={`Input ${n} description`}
                      data-testid={PLAYBOOKS_TEST_IDS.inputDescription(n)}
                      aria-invalid={noDescription}
                      aria-describedby={noDescription ? descriptionNote : undefined}
                      maxLength={200}
                      value={row.description}
                      readOnly={readOnly}
                      onChange={(event) => set(index, { description: event.target.value })}
                    />
                    {noDescription && (
                      <span id={descriptionNote} className="text-meta text-bad">
                        {MISSING_TEXT}
                      </span>
                    )}
                  </label>
                  <label className="flex min-h-9 items-center gap-1.5 text-meta text-ink">
                    <input
                      type="checkbox"
                      className="accent-accent"
                      aria-label={`Input ${n} required`}
                      data-testid={PLAYBOOKS_TEST_IDS.inputRequired(n)}
                      checked={row.required}
                      disabled={readOnly}
                      onChange={(event) => set(index, { required: event.target.checked })}
                    />
                    <span className="sm:sr-only">Required</span>
                  </label>
                  <label className="grid grid-cols-1 gap-1">
                    <span className={CELL_LABEL}>Example</span>
                    <input
                      className="field"
                      aria-label={`Input ${n} example`}
                      data-testid={PLAYBOOKS_TEST_IDS.inputExample(n)}
                      maxLength={120}
                      value={row.example}
                      readOnly={readOnly}
                      onChange={(event) => set(index, { example: event.target.value })}
                    />
                  </label>
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn-ghost max-sm:justify-self-end"
                      aria-label={`Remove input ${n}`}
                      onClick={() => remove(index)}
                    >
                      <span className="sm:hidden">Remove</span>
                      <span aria-hidden className="max-sm:hidden">
                        ×
                      </span>
                    </button>
                  )}
                </div>
                {!showMissing && row.name !== '' && row.description.trim() === '' && (
                  <p role="alert" className="text-meta text-bad">
                    Input {row.name}: {INPUT_LIMITS_TEXT.charAt(0).toLowerCase()}
                    {INPUT_LIMITS_TEXT.slice(1)}
                  </p>
                )}
                {bad && (
                  <p role="alert" className="text-meta text-bad">
                    {INPUT_NAME_TEXT}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.addInput}
            className="btn-ghost"
            disabled={inputs.length >= INPUT_LIMIT}
            onClick={add}
          >
            + Add input
          </button>
          {inputs.length >= INPUT_LIMIT && (
            <span className="text-meta text-ink-muted">A playbook can have up to 25 inputs.</span>
          )}
        </div>
      )}
    </section>
  );
}

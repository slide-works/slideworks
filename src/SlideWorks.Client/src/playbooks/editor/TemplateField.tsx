import { useId, type ReactNode } from 'react';
import type { LooksLoad } from '../../look/useLooks';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookTemplateView } from '../types';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';

export type TemplateFieldProps = {
  looks: LooksLoad;
  // The draft's template ref, null for the default.
  value: string | null;
  // The saved playbook's template, to name a ref the list doesn't have and to say why it can't be used.
  saved: PlaybookTemplateView | null;
  readOnly: boolean;
  invalid: boolean;
  error: ReactNode;
  onChange(ref: string | null): void;
  onBrowse(): void;
};

const WHY: Record<string, string> = {
  notShared: 'not shared with you',
  missing: 'no longer there',
};

// What the amber state says about a template the person can't use, or null when it is fine.
function unusable(template: PlaybookTemplateView | null): string | null {
  if (template === null || template.usable) return null;
  return template.reason === 'archived'
    ? 'Archived'
    : `Not usable: ${WHY[template.reason ?? ''] ?? 'unavailable'}`;
}

// The template picker: a list of names (no template means the default one, D10) and "Browse templates…" (D7).
export function TemplateField({
  looks,
  value,
  saved,
  readOnly,
  invalid,
  error,
  onChange,
  onBrowse,
}: TemplateFieldProps) {
  const id = useId();
  const options = looks.kind === 'loaded' ? looks.looks.templates : [];
  const defaultName = options.find((option) => option.isDefault)?.label;
  const known = options.some((option) => option.ref === value);
  const current = saved !== null && saved.ref === value ? saved : null;
  const warning = unusable(current);
  const name = options.find((option) => option.ref === value)?.label ?? current?.name ?? null;

  return (
    <div className="grid grid-cols-1 gap-1">
      <label htmlFor={id} className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
        Template
      </label>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <select
          id={id}
          data-testid={PLAYBOOKS_TEST_IDS.template}
          className="field min-w-0 basis-full sm:flex-1 sm:basis-0"
          aria-invalid={invalid}
          value={value ?? ''}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">
            {defaultName === undefined ? 'Default template' : `Default template (${defaultName})`}
          </option>
          {value !== null && !known && <option value={value}>{current?.name ?? value}</option>}
          {options.map((option) => (
            <option key={option.ref} value={option.ref}>
              {option.label}
            </option>
          ))}
        </select>
        {!readOnly && (
          <button
            type="button"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.browseTemplates}
            className="btn-ghost"
            aria-haspopup="dialog"
            disabled={looks.kind !== 'loaded'}
            onClick={onBrowse}
          >
            Browse templates…
          </button>
        )}
      </div>
      {warning !== null && (
        <span data-testid={PLAYBOOKS_TEST_IDS.templateWarning} className="text-meta text-warn">
          {warning}
        </span>
      )}
      {looks.kind === 'failed' && <span className="text-meta text-bad">{looks.message}</span>}
      <span className="text-meta text-ink-muted">
        The look of the deck and the layouts it can use.
        {name !== null &&
          warning === null &&
          ` Decks are made on the latest published version of ${name} when the agent runs the playbook.`}
      </span>
      {error}
    </div>
  );
}

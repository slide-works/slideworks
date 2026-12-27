import { useState, type FormEvent } from 'react';
import type { LooksView } from '../../api/types';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { TemplatePreview } from '../../look/TemplatePreview';
import { OwnerTag, TemplateRow } from '../../look/TemplateRow';
import { inGroups, paletteFor } from '../../look/templateLooks';
import { pinFoot } from '../sharing/pinFoot';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';

export type TemplateDialogProps = {
  looks: LooksView;
  // The draft's template ref, null for the default.
  selected: string | null;
  onUse(ref: string | null): void;
  onClose(): void;
};

// "Choose a template": the New deck dialog's rows and preview, plus the default and a link to Templates (D7).
export function TemplateDialog({ looks, selected, onUse, onClose }: TemplateDialogProps) {
  const [picked, setPicked] = useState(selected);
  const fallback = looks.templates.find((entry) => entry.isDefault);
  // Undefined when the playbook's template is one the person can't pick: no row is checked until they choose.
  const template =
    picked === null ? fallback : looks.templates.find((entry) => entry.ref === picked);
  const palette = template && paletteFor(looks, template);
  const usable = picked === null || template !== undefined;

  const use = (event: FormEvent) => {
    event.preventDefault();
    if (usable) onUse(picked);
  };

  const row = (value: string) => ({
    group: 'playbook-template',
    value,
    checked: (picked ?? '') === value,
    testId: PLAYBOOK_EDITOR_TEST_IDS.templateOption,
    radioTestId: PLAYBOOK_EDITOR_TEST_IDS.templateRadio,
    onChoose: () => setPicked(value || null),
  });

  return (
    <ModalDialog
      labelledBy="playbook-template-heading"
      describedBy="playbook-template-hint"
      testId={PLAYBOOK_EDITOR_TEST_IDS.templateDialog}
      widthClassName="max-w-4xl"
      onClose={onClose}
    >
      <form className="grid max-h-[calc(100dvh-3rem)] grid-cols-1 overflow-y-auto" onSubmit={use}>
        <header className="flex flex-wrap items-baseline gap-3 border-b border-edge px-5 py-3 wrap-anywhere">
          <h2 id="playbook-template-heading" className="text-base font-bold text-ink">
            Choose a template
          </h2>
          <span id="playbook-template-hint" className="text-meta text-ink-muted">
            Decks from this playbook get its look and its layouts.
          </span>
        </header>

        <div className="grid grid-cols-1 gap-5 p-5 wrap-anywhere md:grid-cols-2">
          <fieldset
            className="grid min-w-0 grid-cols-1 content-start gap-1.5"
            aria-label="Template"
          >
            <TemplateRow
              {...row('')}
              title="Default template"
              hint={`${fallback ? `${fallback.label}. ` : ''}Decks follow it if the default changes.`}
            />
            {inGroups(looks.templates).map((entry) => (
              <TemplateRow
                key={entry.ref}
                {...row(entry.ref)}
                title={entry.label}
                tag={<OwnerTag template={entry} />}
                hint={entry.purpose}
              />
            ))}
          </fieldset>
          {template && palette && (
            <TemplatePreview
              template={template}
              palette={palette}
              note={`${template.label}: two sample slides`}
              noteTestId={PLAYBOOK_EDITOR_TEST_IDS.templateNote}
            />
          )}
        </div>

        <footer ref={pinFoot} className="dialog-foot flex flex-wrap items-center gap-2">
          <a
            href="/templates"
            target="_blank"
            rel="noopener"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.openTemplates}
            className="tap mr-auto text-meta text-accent-dark underline"
          >
            Open Templates (new tab) ↗
          </a>
          <button
            type="button"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.cancelTemplate}
            className="btn-ghost"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.chooseTemplate}
            className="btn-primary py-1.5"
            disabled={!usable}
          >
            Use this template
          </button>
        </footer>
      </form>
    </ModalDialog>
  );
}

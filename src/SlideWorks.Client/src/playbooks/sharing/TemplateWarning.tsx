import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookSharingView } from '../types';

export type TemplateWarningProps = {
  warning: NonNullable<PlaybookSharingView['templateWarning']>;
  busy: boolean;
  onShareTemplate(): void;
  onLeave(): void;
};

// "{people} can't use the template {template}." with the way out: the owner of the template can share it with them
// too (or leave it), anyone else is told to ask its owner.
export function TemplateWarning({ warning, busy, onShareTemplate, onLeave }: TemplateWarningProps) {
  const { templateName, people, canShareTemplate } = warning;
  return (
    <div
      role="status"
      data-testid={PLAYBOOKS_TEST_IDS.templateWarning}
      className="grid gap-2 border-t border-edge bg-panel-2 px-[18px] py-2.5"
    >
      <p className="text-[12.5px] text-ink">
        {people.join(', ')} can&apos;t use the template {templateName}.
      </p>
      {canShareTemplate ? (
        <div className="flex gap-2">
          <button
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.templateWarningShare}
            className="btn-primary py-1.5"
            disabled={busy}
            onClick={onShareTemplate}
          >
            Share {templateName} with them too
          </button>
          <button
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.templateWarningLeave}
            className="btn-ghost"
            onClick={onLeave}
          >
            Leave it
          </button>
        </div>
      ) : (
        <p
          data-testid={PLAYBOOKS_TEST_IDS.templateWarningAsk}
          className="text-[12.5px] text-ink-muted"
        >
          Ask its owner to share it.
        </p>
      )}
    </div>
  );
}

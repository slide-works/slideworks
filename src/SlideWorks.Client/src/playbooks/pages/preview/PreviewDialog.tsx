import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { useLooks } from '../../../look/useLooks';
import { CopyMessage } from './CopyMessage';
import { previewMessage, type PreviewSubject } from './previewMessage';
import { PAGE_PREVIEW_TEST_IDS } from './testIds';
import { useHasNoAgent } from './useHasNoAgent';

export type PreviewDialogProps = Pick<PreviewSubject, 'page' | 'unsavedText'> & {
  // The files in the form aren't the saved ones; the preview never gets them.
  unsavedFiles: boolean;
  onClose(): void;
};

// "Preview this page": the person picks a template (the default first) and copies the message for their own agent, which
// draws the slides on their computer. Nothing is sent from here.
export function PreviewDialog({ page, unsavedText, unsavedFiles, onClose }: PreviewDialogProps) {
  const looks = useLooks();
  const noAgent = useHasNoAgent();
  // '' is the default template, which the message leaves out.
  const [templateRef, setTemplateRef] = useState('');
  const message = previewMessage({
    page,
    unsavedText,
    templateRef: templateRef === '' ? null : templateRef,
  });
  const templates = looks.kind === 'loaded' ? looks.looks.templates : [];
  const standard = templates.find((template) => template.isDefault);

  return (
    <ModalDialog
      labelledBy="page-preview-title"
      describedBy="page-preview-notes"
      testId={PAGE_PREVIEW_TEST_IDS.dialog}
      onClose={onClose}
    >
      <div className="flex items-center gap-3 border-b border-edge px-5 py-3">
        <h3 id="page-preview-title" className="text-base font-bold text-ink">
          Preview this page
        </h3>
        <button
          type="button"
          data-testid={PAGE_PREVIEW_TEST_IDS.close}
          className="btn-ghost ml-auto"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="grid gap-3 px-5 py-4">
        {unsavedText !== null && (
          <p
            data-testid={PAGE_PREVIEW_TEST_IDS.unsaved}
            className="rounded-lg bg-accent-soft px-3 py-2 text-meta text-ink"
          >
            This previews the text as it is now, without saving it.
          </p>
        )}
        {unsavedFiles && (
          <p data-testid={PAGE_PREVIEW_TEST_IDS.unsavedFiles} className="text-meta text-ink">
            Files you haven't saved aren't part of the preview.
          </p>
        )}
        {looks.kind === 'failed' ? (
          <p role="alert" className="text-meta text-bad">
            {looks.message}
          </p>
        ) : (
          <label className="grid gap-1">
            <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
              Template
            </span>
            <select
              data-testid={PAGE_PREVIEW_TEST_IDS.template}
              className="field"
              value={templateRef}
              disabled={standard === undefined}
              onChange={(event) => setTemplateRef(event.target.value)}
            >
              {standard && <option value="">Default template ({standard.label})</option>}
              {templates
                .filter((template) => !template.isDefault)
                .map((template) => (
                  <option key={template.ref} value={template.ref}>
                    {template.label}
                  </option>
                ))}
            </select>
          </label>
        )}
        <CopyMessage key={message} message={message} />
        <ul id="page-preview-notes" className="grid list-disc gap-1 pl-5 text-meta text-ink-muted">
          <li>Your agent draws the slides on this computer. No deck is made.</li>
          <li>
            The pictures stay in{' '}
            <code className="font-mono">slideworks-previews/{page?.shortName ?? 'new-page'}</code>{' '}
            until the next preview of this page.
          </li>
          <li>
            The first run can take several minutes, because your agent may have to download a
            browser.
          </li>
        </ul>
        {noAgent && (
          <p data-testid={PAGE_PREVIEW_TEST_IDS.connect} className="text-meta text-ink">
            No agent connected yet?{' '}
            <Link to="/profile" className="text-accent-dark underline">
              Connect one
            </Link>
          </p>
        )}
      </div>
    </ModalDialog>
  );
}

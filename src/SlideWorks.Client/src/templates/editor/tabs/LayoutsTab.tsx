import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { templatesApi } from '../../api';
import { editorTabTestId } from '../../testIds';
import { LayoutUploader } from '../layouts/LayoutUploader';
import type { TemplateManifest } from '../../types';
import type { ChangeOutcome } from '../../useTemplateDraft';
import type { EditorTabProps } from '../tabProps';

type Status = 'checking' | 'Needs review' | 'Approved' | 'unknown';

type Review = { status: Status; description: string };

// Whether the owner has approved the layout's current files, and what the upload says the layout is
// for, from the review the server keeps (the editor view carries neither). Asked again when the
// layout's file changes, so a replaced layout reads "Needs review" at once.
function useReview(templateId: string, name: string, file: string): Review {
  const [seen, setSeen] = useState<(Review & { file: string }) | null>(null);
  useEffect(() => {
    let active = true;
    templatesApi.layoutReview(templateId, name).then(
      ({ approved, description }) =>
        active && setSeen({ file, description, status: approved ? 'Approved' : 'Needs review' }),
      () => active && setSeen({ file, description: '', status: 'unknown' }),
    );
    return () => {
      active = false;
    };
  }, [templateId, name, file]);
  return seen?.file === file ? seen : { status: 'checking', description: '' };
}

const STATUS_PILL: Record<Status, { text: string; tone: string }> = {
  checking: { text: 'Checking…', tone: 'pill-neutral' },
  'Needs review': { text: 'Needs review', tone: 'pill-warn' },
  Approved: { text: 'Approved', tone: 'pill-ok' },
  unknown: { text: 'Status unknown', tone: 'pill-neutral' },
};

function LayoutRow({
  templateId,
  name,
  file,
  onRemove,
}: {
  templateId: string;
  name: string;
  file: string;
  onRemove: () => void;
}) {
  const { status, description } = useReview(templateId, name, file);
  return (
    <li
      data-testid="custom-layout-row"
      data-layout-name={name}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
    >
      <div className="grid min-w-0 flex-1 basis-48 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="custom-layout-name" className="font-semibold wrap-anywhere text-ink">
            {name}
          </span>
          <span data-testid="custom-layout-status" className={`pill ${STATUS_PILL[status].tone}`}>
            {STATUS_PILL[status].text}
          </span>
        </div>
        {description === '' ? null : (
          <p className="text-meta wrap-anywhere text-ink-muted">{description}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to={`/templates/${encodeURIComponent(templateId)}/layouts/${encodeURIComponent(name)}`}
          data-layout-link={name}
          className="text-meta font-semibold wrap-anywhere text-accent underline"
        >
          {`${status === 'Approved' ? 'Open' : 'Review'} ${name}`}
        </Link>
        <button
          type="button"
          className="btn-ghost"
          aria-label={`Remove layout ${name}`}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
    </li>
  );
}

// The Custom layouts tab: the draft's layouts with their status and a link to each review page, an
// upload of the three files of one layout, and a remove button per layout (it saves the draft
// without the entry and leaves the stored file). Approving happens on the review page.
export function LayoutsTab({ draft, change }: EditorTabProps) {
  const id = useId();
  const layouts = draft.manifest.customLayouts;
  const section = useRef<HTMLElement>(null);
  const upload = useRef<HTMLButtonElement>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  // Where focus goes once the draft lists the layout that was just uploaded.
  const [focusLink, setFocusLink] = useState<string | null>(null);

  useEffect(() => {
    if (focusLink === null) return;
    const link = section.current?.querySelector<HTMLElement>(
      `[data-layout-link="${CSS.escape(focusLink)}"]`,
    );
    if (link) {
      link.focus();
      setFocusLink(null);
    }
  }, [focusLink, layouts]);

  // Removals and uploads change the one list, so they save one after another, each built from the
  // list the one before left (not from this render's): two quick removals both land, and an upload
  // never brings a removed layout back.
  const newest = useRef(layouts);
  const tail = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    newest.current = layouts;
  }, [layouts]);
  const save = useCallback(
    (update: (kept: TemplateManifest['customLayouts']) => TemplateManifest['customLayouts']) => {
      const run = tail.current.then(async (): Promise<ChangeOutcome> => {
        const next = update(newest.current);
        const outcome = await change({ customLayouts: next });
        if (outcome.ok) newest.current = next;
        return outcome;
      });
      tail.current = run.catch(() => undefined);
      return run;
    },
    [change],
  );

  async function remove(name: string) {
    setRemoveError(null);
    const outcome = await save((kept) => kept.filter((layout) => layout.name !== name));
    if (outcome.ok) upload.current?.focus();
    else setRemoveError(`Could not remove ${name}. Try again.`);
  }

  return (
    <section
      ref={section}
      data-testid={editorTabTestId('layouts')}
      aria-label={`Custom layouts of ${draft.name}`}
      className="panel grid gap-4 p-4"
    >
      <div className="grid gap-1">
        <h2 id={`${id}-heading`} className="text-sm font-semibold text-ink">
          Custom layouts
        </h2>
        <p className="text-meta text-ink-muted">
          Your own slide layouts, each made of an HTML, a CSS and a slots file. Approve each one
          before you publish.
        </p>
      </div>
      <div className="grid gap-2">
        <h3 id={`${id}-list`} className="text-meta font-semibold text-ink-muted">
          Layouts in this template
        </h3>
        {layouts.length === 0 ? (
          <p className="text-meta text-ink-muted">No custom layouts yet.</p>
        ) : (
          <ul aria-labelledby={`${id}-list`} className="grid divide-y divide-edge">
            {layouts.map((layout) => (
              <LayoutRow
                key={layout.name}
                templateId={draft.id}
                name={layout.name}
                file={layout.file}
                onRemove={() => void remove(layout.name)}
              />
            ))}
          </ul>
        )}
        {removeError === null ? null : (
          <p role="alert" className="text-meta text-bad">
            {removeError}
          </p>
        )}
      </div>
      <LayoutUploader
        draft={draft}
        change={change}
        save={save}
        buttonRef={upload}
        onAccepted={setFocusLink}
      />
    </section>
  );
}

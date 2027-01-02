import { useRef, useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import type {
  CreateDeckRequest,
  CreateDeckResult,
  LooksPalette,
  LooksTemplate,
  LooksView,
} from '../api/types';
import { ModalDialog } from '../components/sharing/ModalDialog';
import { countUse } from '../usage/usage';
import { ContrastMark } from './ContrastMark';
import { TemplatePreview } from './TemplatePreview';
import { OwnerTag, TemplateRow } from './TemplateRow';
import { inGroups, paletteFor } from './templateLooks';
import { useLooks } from './useLooks';

export type NewDeckDialogProps = {
  open: boolean;
  onClose(): void;
  onCreated(result: CreateDeckResult): void;
  // The ref of a template to start on (the address /decks?template=<ref>). One the person may not pick opens the dialog on the default.
  initialTemplate?: string | null;
};

type Choice = { template: LooksTemplate; palette: LooksPalette };

function choiceOf(looks: LooksView, template: LooksTemplate | undefined): Choice | null {
  const palette = template && paletteFor(looks, template);
  return template && palette ? { template, palette } : null;
}

function defaultChoice(looks: LooksView): Choice | null {
  return choiceOf(
    looks,
    looks.templates.find((entry) => entry.isDefault),
  );
}

// The palette name a deck on this choice is created with: the one the template sets, as the server lists it.
const paletteNameOf = (choice: Choice) => choice.template.lockedPalette ?? choice.palette.name;

// The palette select's label for a locked palette: the template's own palette is named after the template.
function lockedLabel(choice: Choice): string {
  const name =
    choice.template.lockedPalette === 'template' ? choice.template.label : choice.palette.label;
  return `${name} (set by the template)`;
}

// What the preview shows and what the template puts on its slides.
function previewNote({ template, palette }: Choice): string {
  const { chrome } = template;
  const shown = [
    chrome.tracker && 'tracker',
    chrome.footer !== 'off' && 'footer',
    chrome.progress && 'progress bar',
  ]
    .filter(Boolean)
    .join(', ');
  return [
    `${template.label} · ${palette.label}.`,
    shown && `${shown.charAt(0).toUpperCase()}${shown.slice(1)}.`,
    chrome.deepDivesOnDivider && 'Dividers list deep dives.',
    chrome.draft && 'Draft stamp on by default.',
  ]
    .filter(Boolean)
    .join(' ');
}

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : "Can't reach SlideWorks.";

// "+ New deck", a modal <dialog> (the page behind is inert, Tab wraps, Esc closes): a title, a template and a palette from GET /api/looks (a static
// catalogue, SW-2 D20), with a live preview of two sample slides under the
// chosen look. A template that locks its palette greys the palette out. Create
// POSTs {title, template, palette} to /api/decks; a failed create shows the
// server's error and keeps the dialog open.
export function NewDeckDialog({ open, onClose, onCreated, initialTemplate }: NewDeckDialogProps) {
  if (!open) return null;
  return <OpenDialog onClose={onClose} onCreated={onCreated} initialTemplate={initialTemplate} />;
}

function OpenDialog({ onClose, onCreated, initialTemplate }: Omit<NewDeckDialogProps, 'open'>) {
  const catalogue = useLooks();
  // The person's own pick; until they make one, the catalogue's defaults.
  const [picked, setPicked] = useState<Choice | null>(null);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const looks = catalogue.kind === 'loaded' ? catalogue.looks : null;
  const named = looks?.templates.find((entry) => entry.ref === initialTemplate);
  const unavailable = Boolean(initialTemplate) && looks !== null && named === undefined;
  const choice = picked ?? (looks ? (choiceOf(looks, named) ?? defaultChoice(looks)) : null);
  const locked = choice !== null && choice.template.lockedPalette !== null;

  const chooseTemplate = (template: LooksTemplate) => {
    if (!looks || !choice) return;
    const forced = template.lockedPalette === null ? undefined : paletteFor(looks, template);
    setPicked({ template, palette: forced ?? choice.palette });
  };

  const choosePalette = (name: string) => {
    const palette = looks?.palettes.find((entry) => entry.name === name);
    if (palette && choice) setPicked({ ...choice, palette });
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!choice) return;
    setSaving(true);
    setError(null);
    try {
      const request: CreateDeckRequest = {
        title,
        template: choice.template.ref,
        palette: paletteNameOf(choice),
      };
      const created = await api.post<CreateDeckResult>('/api/decks', request);
      countUse('deck.created');
      onCreated(created);
    } catch (failure) {
      setSaving(false);
      setError(errorText(failure));
      titleRef.current?.focus();
    }
  };

  return (
    <ModalDialog
      labelledBy="new-deck-heading"
      describedBy="new-deck-hint"
      testId="new-deck-dialog"
      widthClassName="max-w-4xl"
      onClose={onClose}
    >
      {/* The scroll padding keeps a row chosen with the keys clear of the footer that stays in view. */}
      <form
        className="grid max-h-[calc(100dvh-3rem)] scroll-pb-28 gap-0 overflow-y-auto"
        onSubmit={create}
      >
        <header className="flex flex-wrap items-baseline gap-3 border-b border-edge px-5 py-3 sideways:py-1.5">
          <h2 id="new-deck-heading" className="text-base font-bold text-ink">
            New deck
          </h2>
          {/* Sideways the choices need the height: the hint is still read out. */}
          <span id="new-deck-hint" className="text-meta text-ink-muted sideways:sr-only">
            An agent makes the same choices with <code>create_deck {'{template, palette}'}</code>.
          </span>
        </header>

        <div data-testid="new-deck-form" className="grid gap-5 p-5 md:grid-cols-2 sideways:pt-2">
          <div className="grid content-start gap-4 sideways:gap-2">
            <label className="grid gap-1 sideways:flex sideways:items-center sideways:gap-3">
              <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
                Title
              </span>
              <input
                ref={titleRef}
                autoFocus
                required
                aria-invalid={error !== null}
                aria-describedby={error ? 'new-deck-error' : undefined}
                data-testid="new-deck-title"
                className="field sideways:flex-1"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>

            {catalogue.kind === 'loading' && (
              <p
                role="status"
                data-testid="new-deck-looks-loading"
                className="text-meta text-ink-muted"
              >
                Loading templates and palettes…
              </p>
            )}

            {catalogue.kind === 'failed' && (
              <p role="alert" data-testid="new-deck-looks-error" className="text-meta text-bad">
                {catalogue.message}
              </p>
            )}

            {looks && choice && (
              <>
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1 text-xs font-semibold tracking-wider text-ink-muted uppercase">
                    Template
                  </legend>
                  {unavailable && (
                    <p
                      role="status"
                      data-testid="new-deck-template-unavailable"
                      className="text-meta text-ink-muted"
                    >
                      That template is not available to you.
                    </p>
                  )}
                  {inGroups(looks.templates).map((template) => (
                    <TemplateRow
                      key={template.ref}
                      group="template"
                      value={template.ref}
                      checked={template.ref === choice.template.ref}
                      testId="new-deck-template"
                      radioTestId={`new-deck-template-${template.ref}`}
                      title={template.label}
                      tag={<OwnerTag template={template} />}
                      hint={template.purpose}
                      onChoose={() => chooseTemplate(template)}
                    />
                  ))}
                </fieldset>

                <label className="grid gap-1.5">
                  <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
                    Palette
                  </span>
                  <select
                    data-testid="new-deck-palette"
                    className="field"
                    value={choice.palette.name}
                    disabled={locked}
                    aria-describedby="new-deck-palette-note"
                    onChange={(event) => choosePalette(event.target.value)}
                  >
                    {locked ? (
                      <option value={paletteNameOf(choice)}>{lockedLabel(choice)}</option>
                    ) : (
                      looks.palettes.map((palette) => (
                        <option key={palette.name} value={palette.name}>
                          {palette.isDefault ? `${palette.label} (default)` : palette.label}
                        </option>
                      ))
                    )}
                  </select>
                  <span aria-hidden className="flex h-4 overflow-hidden rounded">
                    {choice.palette.swatch.map((colour, index) => (
                      <span key={index} className="flex-1" style={{ background: colour }} />
                    ))}
                  </span>
                  <span
                    id="new-deck-palette-note"
                    data-testid="new-deck-palette-note"
                    className={`text-meta ${
                      !locked && choice.palette.contrast.pass ? 'text-ok' : 'text-ink-muted'
                    }`}
                  >
                    {!locked && choice.palette.contrast.pass && <ContrastMark pass />}
                    {locked
                      ? `The ${choice.template.label} template locks its palette.`
                      : choice.palette.contrast.pass
                        ? 'Built-in palette. All pairs pass.'
                        : `Lowest pair: ${choice.palette.contrast.lowest.pair}.`}
                  </span>
                </label>
              </>
            )}
          </div>

          {choice && (
            <TemplatePreview
              template={choice.template}
              palette={choice.palette}
              note={previewNote(choice)}
              noteTestId="new-deck-preview-note"
            />
          )}
        </div>

        <footer className="dialog-foot flex flex-wrap items-center gap-2 sideways:py-1">
          {error ? (
            <p
              id="new-deck-error"
              role="alert"
              data-testid="new-deck-error"
              className="mr-auto text-meta text-bad"
            >
              {error}
            </p>
          ) : (
            <p className="mr-auto text-meta text-ink-muted">Both can be changed later.</p>
          )}
          {/* The two buttons wrap together, never one alone. */}
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              data-testid="new-deck-cancel"
              className="btn-ghost"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="new-deck-create"
              className="btn-primary py-1.5"
              disabled={saving || choice === null}
            >
              Create deck
            </button>
          </span>
        </footer>
      </form>
    </ModalDialog>
  );
}

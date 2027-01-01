import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FooterMode } from '../../../api/types';
import { LAYOUT_NAMES } from '../../../slides/slots';
import { editorTabTestId } from '../../testIds';
import type { TemplateManifest } from '../../types';
import type { ChangeOutcome } from '../../useTemplateDraft';
import { fieldOfPath, linesOf, omit, type BasicsField } from '../basics/fields';
import { SHAPE_CHOICES, shapeChoiceOf, shapeFor } from '../basics/shapeChoices';
import { leftForDialog, movedOn, useHold, useTyping, type EditorTabProps } from '../tabProps';

// join, poll, qa, the question types, the quiz, the timer slide and the wheel are allowed in every template, so they are not chips.
const ALWAYS = [
  'join',
  'poll',
  'qa',
  'scales',
  'ranking',
  'points',
  'grid',
  'guess',
  'pin',
  'quiz',
  'timer',
  'wheel',
];
const CHIPS = LAYOUT_NAMES.filter((name) => !ALWAYS.includes(name));
const ALWAYS_SENTENCE = `${ALWAYS.slice(0, -1).join(', ')} and ${ALWAYS.at(-1)} are always allowed.`;

const FOOTERS: { value: FooterMode; label: string }[] = [
  { value: 'author', label: 'Footer shows the author' },
  { value: 'date', label: 'Footer shows the date' },
  { value: 'off', label: 'No footer' },
];

const CHROME_TICKS: { field: BasicsField; key: keyof TemplateManifest['chrome']; label: string }[] =
  [
    { field: 'tracker', key: 'tracker', label: 'Part tracker' },
    { field: 'progress', key: 'progress', label: 'Progress bar' },
    { field: 'deepDivesOnDivider', key: 'deepDivesOnDivider', label: 'Dividers list deep dives' },
    { field: 'draft', key: 'draft', label: 'Draft stamp on new decks' },
  ];

const SEGMENT =
  'relative flex-1 bg-panel px-3 py-1.5 text-center whitespace-nowrap pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:justify-center has-checked:bg-accent-soft has-checked:font-semibold has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent';
const SEGMENT_INPUT = 'absolute inset-0 cursor-pointer appearance-none';
// A tick and its words, as one row a finger can hit.
const TICK_ROW =
  'pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:gap-2';

type TextField = 'label' | 'name' | 'purpose' | 'outline' | 'houseStyle';
const isList = (field: TextField) => field === 'outline' || field === 'houseStyle';

// What is on screen ahead of the server: structured fields that were changed and not yet read back.
type Pending = Partial<Pick<TemplateManifest, 'chrome' | 'layouts' | 'shape'>>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The Basics tab: name, short name, purpose, the layouts allowed, chrome defaults, the footer, the
// outline and house style, and the corner shape. A text field saves when it loses focus, a tick, a
// chip or a choice at once. The form is one stable tree: a save never re-mounts it, so focus stays
// where the person is. A refused field keeps what was typed, shows the server's sentence beside it
// and takes focus; a failure with no field (the server could not be reached, a stale revision) is
// shown by the editor's frame, which also owns Retry and Reload.
export function BasicsTab({ draft, change, settled, hold, dropRefusal, typing }: EditorTabProps) {
  const manifest = draft.manifest;
  const id = useId();
  const [typed, setTyped] = useState<Partial<Record<TextField, string>>>({});
  const [pending, setPending] = useState<Pending>({});
  const [errors, setErrors] = useState<Partial<Record<BasicsField, string>>>({});
  const pendingRef = useRef<Pending>({});
  const sent = useRef<Partial<Record<string, string>>>({});
  // Text fields that did not save (refused, or no answer): they hold Publish while what was typed
  // differs from the saved value.
  const [rejected, setRejected] = useState<Partial<Record<string, true>>>({});
  useHold(
    hold,
    (Object.keys(typed) as TextField[]).some(
      (field) =>
        rejected[field] &&
        !same(isList(field) ? linesOf(typed[field] ?? '') : typed[field], manifest[field]),
    ),
  );
  // Text fields whose save got no answer: the frame still has the value to send again.
  const unanswered = useRef<Partial<Record<string, true>>>({});
  // The last value the server refused for a text field: not sent again until the text changes.
  const refused = useRef<Partial<Record<string, string>>>({});
  // How many saves of each key have been made: only the newest one's answer ends "on its way".
  const sends = useRef<Partial<Record<string, number>>>({});
  // Structured values whose save got no answer: the frame sends them again under the next change.
  const failedKeys = useRef<Pending>({});
  // While a value is on its way, the box is compared with it: that is what the server is about to hold.
  useTyping(typing, () =>
    (Object.keys(typed) as TextField[]).some((field) => {
      const value = isList(field) ? linesOf(typed[field] ?? '') : typed[field];
      const out = sent.current[field];
      if (out !== undefined) return out !== JSON.stringify(value);
      return refused.current[field] !== JSON.stringify(value) && !same(value, manifest[field]);
    }),
  );

  const chrome = pending.chrome ?? manifest.chrome;
  const layouts = pending.layouts ?? manifest.layouts;
  const shape = pending.shape ?? manifest.shape;

  const textOf = (field: TextField): string => {
    if (typed[field] !== undefined) return typed[field];
    const value = manifest[field];
    return typeof value === 'string' ? value : value.join('\n');
  };

  const clearError = (field: BasicsField) =>
    setErrors((current) => {
      if (current[field] === undefined) return current;
      return omit(current, field);
    });

  const setPend = (next: Pending) => {
    pendingRef.current = next;
    setPending(next);
  };

  // The frame has saved or dropped what had no answer: draw the draft, not the value held here.
  useEffect(() => {
    let next = pendingRef.current;
    for (const name of Object.keys(failedKeys.current) as (keyof Pending)[]) {
      if (sent.current[name] !== undefined) continue;
      next = omit(next, name);
      failedKeys.current = omit(failedKeys.current, name);
    }
    if (next !== pendingRef.current) setPend(next);
  }, [settled]);

  // What came of a save: forget what was on screen ahead of the server, or say why not.
  const settle =
    (key: keyof TemplateManifest, value: unknown, carried: Pending, nth: number) =>
    (outcome: ChangeOutcome) => {
      if (sends.current[key] === nth) delete sent.current[key];
      // The held-over values this save carried: it answered, so they are saved or refused with it.
      const forgetCarried = () => {
        let next = pendingRef.current;
        for (const name of Object.keys(carried) as (keyof Pending)[]) {
          if (same(next[name], carried[name])) next = omit(next, name);
          failedKeys.current = omit(failedKeys.current, name);
        }
        if (next !== pendingRef.current) setPend(next);
      };
      if (outcome.ok) {
        forgetCarried();
        if (key === 'chrome' || key === 'layouts' || key === 'shape') {
          if (same(pendingRef.current[key], value)) {
            setPend(omit(pendingRef.current, key));
          }
        } else {
          const text = key as TextField;
          setTyped((current) => {
            const raw = current[text];
            if (raw === undefined || !same(isList(text) ? linesOf(raw) : raw, value))
              return current;
            return omit(current, text);
          });
        }
        return;
      }
      if (outcome.code === 'stale_revision') {
        // Typed text stays until the person has reloaded: it is theirs, not the server's.
        setPend({});
        setErrors({});
        return;
      }
      if (outcome.code === null) {
        if (key === 'chrome' || key === 'layouts' || key === 'shape') {
          failedKeys.current = { ...failedKeys.current, [key]: value };
        } else {
          unanswered.current[key] = true;
          setRejected((current) => ({ ...current, [key]: true }));
        }
        return;
      }
      // Only its own: the frame sends the earlier ones again by themselves.
      failedKeys.current = omit(failedKeys.current, key as keyof Pending);
      const at = fieldOfPath(outcome.path);
      // Text typed since: the refusal is of a value the box no longer holds. (One that names
      // another field is about a value this save carried for it, and is shown there.)
      if (
        key !== 'chrome' &&
        key !== 'layouts' &&
        key !== 'shape' &&
        (at === null || at === key) &&
        movedOn(`${id}-${key}`, (raw) => same(isList(key as TextField) ? linesOf(raw) : raw, value))
      ) {
        dropRefusal?.();
        return;
      }
      if (outcome.code !== null && (key === 'chrome' || key === 'layouts' || key === 'shape')) {
        // Refused: the frame draws the saved value again, so this tab does too.
        if (same(pendingRef.current[key], value)) setPend(omit(pendingRef.current, key));
      } else if (outcome.code !== null) {
        refused.current[key] = JSON.stringify(value);
        setRejected((current) => ({ ...current, [key]: true }));
      }
      if (at !== null) {
        setErrors((current) => ({ ...current, [at]: outcome.message }));
        document.getElementById(`${id}-${at}`)?.focus();
      }
    };

  const save = (field: BasicsField, key: keyof TemplateManifest, value: unknown) => {
    clearError(field);
    sent.current[key] = JSON.stringify(value);
    delete refused.current[key];
    delete unanswered.current[key];
    setRejected((current) => omit(current, key));
    const carried = { ...failedKeys.current };
    const nth = (sends.current[key] ?? 0) + 1;
    sends.current[key] = nth;
    void change({ [key]: value } as Partial<TemplateManifest>).then(
      settle(key, value, carried, nth),
    );
  };

  // Text: sent when the field loses focus and the text is not what the draft already holds.
  const commitText = (field: TextField) => {
    const raw = typed[field];
    if (raw === undefined) return;
    const value = isList(field) ? linesOf(raw) : raw;
    // Put back after no answer: sent, so that the frame does not send the undone value later.
    if (same(value, manifest[field]) && !unanswered.current[field]) {
      setTyped((current) => omit(current, field));
      delete refused.current[field];
      clearError(field);
      return;
    }
    if (sent.current[field] === JSON.stringify(value)) return;
    if (refused.current[field] === JSON.stringify(value)) return;
    save(field, field, value);
  };

  const apply = (field: BasicsField, key: 'chrome' | 'layouts' | 'shape', value: unknown) => {
    setPend({ ...pendingRef.current, [key]: value });
    save(field, key, value);
  };

  const tick = (field: BasicsField, key: keyof TemplateManifest['chrome'], value: unknown) =>
    apply(field, 'chrome', { ...(pendingRef.current.chrome ?? manifest.chrome), [key]: value });

  const toggleLayout = (name: string) => {
    const current = pendingRef.current.layouts ?? manifest.layouts;
    const next = current.includes(name)
      ? current.filter((existing) => existing !== name)
      : [...current, name];
    // Chips keep the catalogue's order; a name the catalogue does not know stays at the end.
    const order = (layout: string) => {
      const at = (LAYOUT_NAMES as readonly string[]).indexOf(layout);
      return at === -1 ? LAYOUT_NAMES.length : at;
    };
    apply(
      'layouts',
      'layouts',
      [...next].sort((a, b) => order(a) - order(b)),
    );
  };

  const described = (field: BasicsField, ...extra: string[]) =>
    [...extra, errors[field] === undefined ? '' : `${id}-${field}-error`]
      .filter((part) => part !== '')
      .join(' ') || undefined;
  const invalid = (field: BasicsField) => (errors[field] === undefined ? undefined : true);
  const errorOf = (field: BasicsField) =>
    errors[field] === undefined ? null : (
      <p id={`${id}-${field}-error`} className="text-meta text-bad">
        {errors[field]}
      </p>
    );

  // content-start: in the two-column row the shorter cell (no hint) would otherwise stretch its rows to the taller
  // cell's height, growing its input and pushing it down. min-w-0: an input's intrinsic width would hold its column
  // wider than the card.
  const textInput = (field: 'label' | 'name' | 'purpose', title: string, hint?: ReactNode) => (
    <div className="grid min-w-0 content-start gap-1">
      <label htmlFor={`${id}-${field}`} className="text-meta font-semibold text-ink-muted">
        {title}
      </label>
      <input
        id={`${id}-${field}`}
        type="text"
        className="field min-w-0"
        value={textOf(field)}
        aria-invalid={invalid(field)}
        aria-describedby={described(field, hint ? `${id}-${field}-hint` : '')}
        onChange={(event) => setTyped((current) => ({ ...current, [field]: event.target.value }))}
        onBlur={(event) => leftForDialog(event) || commitText(field)}
      />
      {hint && (
        <p id={`${id}-${field}-hint`} className="text-meta text-ink-muted">
          {hint}
        </p>
      )}
      {errorOf(field)}
    </div>
  );

  const textArea = (field: 'outline' | 'houseStyle', title: string, hint: string) => (
    <div className="grid gap-1">
      <label htmlFor={`${id}-${field}`} className="text-meta font-semibold text-ink-muted">
        {title}
      </label>
      <textarea
        id={`${id}-${field}`}
        rows={5}
        className="field"
        value={textOf(field)}
        aria-invalid={invalid(field)}
        aria-describedby={described(field, `${id}-${field}-hint`)}
        onChange={(event) => setTyped((current) => ({ ...current, [field]: event.target.value }))}
        onBlur={(event) => leftForDialog(event) || commitText(field)}
      />
      <p id={`${id}-${field}-hint`} className="text-meta text-ink-muted">
        {hint}
      </p>
      {errorOf(field)}
    </div>
  );

  const choice = shapeChoiceOf(shape);
  return (
    <section
      data-testid={editorTabTestId('basics')}
      aria-labelledby={`${id}-heading`}
      className="panel grid gap-6 p-4"
    >
      <h2 id={`${id}-heading`} className="text-sm font-semibold text-ink">
        Basics
      </h2>

      <div className="grid gap-4 sm:grid-cols-2">
        {textInput('label', 'Name')}
        {textInput('name', 'Short name', 'Shown to agents in list_templates.')}
      </div>
      {textInput(
        'purpose',
        'What it is for',
        'Agents read this in list_templates to pick a template.',
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-meta font-semibold text-ink-muted">Layouts allowed</legend>
        <div className="flex flex-wrap gap-2">
          {CHIPS.map((name, index) => (
            <button
              key={name}
              type="button"
              id={index === 0 ? `${id}-layouts` : undefined}
              aria-pressed={layouts.includes(name)}
              aria-describedby={described('layouts')}
              data-testid={`template-layout-chip-${name}`}
              className={`tap rounded-full border px-2.5 py-0.5 text-meta ${
                layouts.includes(name)
                  ? 'border-accent bg-accent-soft text-ink'
                  : 'border-edge text-ink-muted'
              }`}
              onClick={() => toggleLayout(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="text-meta text-ink-muted">{ALWAYS_SENTENCE}</p>
        {errorOf('layouts')}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-2 text-meta sm:grid-cols-2">
        <legend className="mb-2 font-semibold text-ink-muted">Chrome defaults</legend>
        {CHROME_TICKS.map(({ field, key, label }) => (
          <div key={key}>
            <label className={TICK_ROW}>
              <input
                id={`${id}-${field}`}
                type="checkbox"
                checked={chrome[key] === true}
                aria-invalid={invalid(field)}
                aria-describedby={described(field)}
                onChange={(event) => tick(field, key, event.target.checked)}
              />{' '}
              {label}
            </label>
            {errorOf(field)}
          </div>
        ))}
        <div>
          <label className={TICK_ROW}>
            <input
              id={`${id}-topBar`}
              type="checkbox"
              checked={chrome.topBar === 'accent'}
              aria-invalid={invalid('topBar')}
              aria-describedby={described('topBar')}
              onChange={(event) =>
                tick('topBar', 'topBar', event.target.checked ? 'accent' : 'none')
              }
            />{' '}
            Accent bar across the top
          </label>
          {errorOf('topBar')}
        </div>
        <div className="grid gap-1 sm:col-span-2">
          <label htmlFor={`${id}-footer`} className="sr-only">
            Footer
          </label>
          <select
            id={`${id}-footer`}
            className="field"
            value={chrome.footer}
            aria-invalid={invalid('footer')}
            aria-describedby={described('footer')}
            onChange={(event) => tick('footer', 'footer', event.target.value as FooterMode)}
          >
            {FOOTERS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {errorOf('footer')}
        </div>
      </fieldset>

      {textArea('outline', 'Outline', 'One line each. Agents get these back from create_deck.')}
      {textArea('houseStyle', 'House style', 'One line each. The rules agents write by.')}

      <fieldset className="grid gap-1">
        <legend className="mb-2 text-meta font-semibold text-ink-muted">Shape</legend>
        {/* Radio buttons drawn as one segmented control: each covers its segment, unseen. */}
        <div className="flex w-full flex-wrap gap-px overflow-hidden rounded-md border border-edge bg-edge text-meta">
          {SHAPE_CHOICES.map(({ radius, label }) => (
            <label key={radius} className={SEGMENT}>
              <input
                type="radio"
                name={`${id}-shape`}
                id={radius === (choice ?? SHAPE_CHOICES[0].radius) ? `${id}-shape` : undefined}
                className={SEGMENT_INPUT}
                checked={choice === radius}
                aria-describedby={described('shape')}
                onChange={() => apply('shape', 'shape', shapeFor(radius, shape.shadow))}
              />
              {label}
            </label>
          ))}
          {choice === null && (
            <label className={SEGMENT}>
              <input
                type="radio"
                name={`${id}-shape`}
                className={SEGMENT_INPUT}
                checked
                disabled
                readOnly
              />
              Custom ({shape.radius.md} px)
            </label>
          )}
        </div>
        <p className="text-meta text-ink-muted">
          Corner radius of cards and panels. Choosing a size sets all four corners. The slide scale
          is fixed for every template.
        </p>
        {errorOf('shape')}
      </fieldset>
    </section>
  );
}

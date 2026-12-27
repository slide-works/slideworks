import { useEffect, useRef, useState } from 'react';
import { languageOf } from '../../translations/languages';
import { formatBytes } from './formatSpeech';
import { ADMIN_SPEECH_TEST_IDS as IDS } from './testIds';
import type { AdminSpeechModel } from './types';

type Props = {
  models: AdminSpeechModel[];
  busy: boolean;
  // Each resolves true when the server accepted the change.
  onMakeActive: (id: string) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
};

type Group = { key: string; title: string; models: AdminSpeechModel[] };

const VOICE_DETECTOR = 'Voice detector';

// Speech models grouped by the language they hear, in the order each language first appears; a model for several
// languages sits under each. Voice detectors (no language) come last.
function groupsOf(models: AdminSpeechModel[]): Group[] {
  const groups: Group[] = [];
  for (const model of models.filter((m) => m.purpose === 'stt')) {
    for (const code of model.languages) {
      let group = groups.find((g) => g.key === code);
      if (group === undefined) {
        group = { key: code, title: languageOf(code)?.englishName ?? code, models: [] };
        groups.push(group);
      }
      group.models.push(model);
    }
  }
  const detectors = models.filter((m) => m.purpose === 'vad');
  if (detectors.length > 0) groups.push({ key: 'vad', title: VOICE_DETECTOR, models: detectors });
  return groups;
}

// The manifest: one block per language, each model with its size, licence and when it was added, Active on the one in
// use and Make active on the others. Every button names its model.
export function ModelManifest({ models, busy, onMakeActive, onRemove }: Props) {
  const groups = groupsOf(models);
  const section = useRef<HTMLElement>(null);
  // A button that did its job is replaced or deleted, so keyboard focus moves on: to the model's row after Make active,
  // to the manifest after Remove. The target waits in state and is focused by the effect after the next render; each
  // request is a new object, so asking for the same target twice still moves focus.
  const [focusTarget, setFocusTarget] = useState<{ id: string | null } | null>(null);
  useEffect(() => {
    if (!focusTarget) return;
    const root = section.current;
    const target =
      focusTarget.id === null
        ? root
        : root?.querySelector<HTMLElement>(`[data-model-id="${CSS.escape(focusTarget.id)}"]`);
    target?.focus();
  }, [focusTarget]);
  const makeActive = async (id: string) => {
    if (await onMakeActive(id)) setFocusTarget({ id });
  };
  const remove = async (id: string) => {
    if (await onRemove(id)) setFocusTarget({ id: null });
  };
  return (
    <section
      ref={section}
      tabIndex={-1}
      data-testid={IDS.models}
      aria-label="Speech models"
      className="grid gap-4 outline-none"
    >
      {groups.length === 0 && (
        <p className="panel px-4 py-3 text-meta text-ink-muted">No speech models yet.</p>
      )}
      {groups.map((group) => (
        <div key={group.key} className="panel grid gap-1 px-4 py-3">
          <h4 className="text-meta font-semibold text-ink">{group.title}</h4>
          <ul className="grid divide-y divide-edge">
            {group.models.map((model) => (
              <li
                key={model.id}
                data-testid={IDS.modelRow}
                data-model-id={model.id}
                tabIndex={-1}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-meta outline-none"
              >
                <span className="min-w-0 flex-1 break-all font-medium text-ink max-sm:basis-full max-sm:wrap-anywhere max-sm:[word-break:normal]">
                  {model.id}
                </span>
                <span className="text-ink-muted">{formatBytes(model.bytes)}</span>
                <span className="text-ink-muted">{model.licence ?? 'No licence given'}</span>
                <span className="text-ink-muted">Added {model.addedLabel}</span>
                {model.active ? (
                  <span data-testid={IDS.modelActive} className="font-semibold text-accent">
                    Active
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid={IDS.makeActive}
                    aria-label={`Make ${model.id} active`}
                    disabled={busy}
                    onClick={() => void makeActive(model.id)}
                    className="btn-ghost"
                  >
                    Make active
                  </button>
                )}
                <button
                  type="button"
                  data-testid={IDS.remove}
                  aria-label={`Remove ${model.id}`}
                  disabled={busy}
                  onClick={() => void remove(model.id)}
                  className="btn-ghost"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

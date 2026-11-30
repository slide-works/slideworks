import { AddModelForm } from '../speech/AddModelForm';
import { CleanupTable } from '../speech/CleanupTable';
import { LatencyTable } from '../speech/LatencyTable';
import { ModelManifest } from '../speech/ModelManifest';
import { ADMIN_SPEECH_TEST_IDS as SPEECH } from '../speech/testIds';
import { useAdminSpeech } from '../speech/useAdminSpeech';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';

// The Speech to text tab (SW-884 D19): the speech model manifest with one active model per language, the add form, and
// the latency table by model pair. It reads and writes /api/admin/speech itself (useAdminSpeech); the page only hosts it.
export function SpeechTab() {
  const { state, error, busy, makeActive, remove, add } = useAdminSpeech();

  return (
    <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.speechPanel} className="grid gap-6">
      {state.kind === 'loading' && (
        <p data-testid={SPEECH.loading} className="text-meta text-ink-muted">
          Loading…
        </p>
      )}
      {state.kind === 'failed' && (
        <p role="alert" data-testid={SPEECH.failed} className="panel px-4 py-3 text-meta text-bad">
          {state.message}
        </p>
      )}
      {state.kind === 'loaded' && (
        <div data-testid={SPEECH.panel} className="grid gap-6">
          {error !== null && (
            <p
              role="alert"
              data-testid={SPEECH.error}
              className="panel px-4 py-3 text-meta text-bad"
            >
              {error}
            </p>
          )}
          <ModelManifest
            models={state.view.models}
            busy={busy}
            onMakeActive={makeActive}
            onRemove={remove}
          />
          <AddModelForm busy={busy} onAdd={add} />
          <LatencyTable rows={state.view.latency} windowLabel={state.view.windowLabel} />
          <CleanupTable rows={state.view.cleanup} />
        </div>
      )}
    </div>
  );
}

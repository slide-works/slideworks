import { AddOpenRouterModel } from './AddOpenRouterModel';
import { DefaultPicker } from './DefaultPicker';
import { EveryPairMap } from './EveryPairMap';
import { ModelCards } from './ModelCards';
import { PairsTable } from './PairsTable';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// The Models and pairs tab: the model cards and the default, the pair overrides, then every pair at a glance. Each part
// gets the page's props as they are. With no models in the server config there is nothing to pick, so the tab only
// says where models come from.
export function ModelsTab(props: AdminTranslationsPartProps) {
  if (props.view.models.length === 0) {
    return (
      <div
        data-testid={ADMIN_TRANSLATIONS_TEST_IDS.noModels}
        className="panel grid gap-1 px-4 py-4 text-meta"
      >
        <p className="font-semibold text-ink">No translation models are set up on this server.</p>
        <p className="text-ink-muted">
          Add an OpenRouter model here, or add self-hosted models under{' '}
          <code>Translation:Models</code> in the server config. Until then nothing is translated.
        </p>
        <div>
          <AddOpenRouterModel {...props} />
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-6">
      <ModelCards {...props} />
      <DefaultPicker {...props} />
      <PairsTable {...props} />
      <EveryPairMap {...props} />
    </div>
  );
}

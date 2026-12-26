import { AddOpenRouterModel } from './AddOpenRouterModel';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// What both tabs say when the server has no models: there is nothing to pick or try, only where models come from.
export function NoModels(props: AdminTranslationsPartProps) {
  return (
    <div data-testid={IDS.noModels} className="panel grid gap-3 px-4 py-4 text-meta">
      <div className="grid gap-1">
        <p className="font-semibold text-ink">No translation models are set up on this server.</p>
        <p className="text-ink-muted">
          Add an OpenRouter model here, or add self-hosted models under{' '}
          <code>Translation:Models</code> in the server config. Until then nothing is translated.
        </p>
      </div>
      <AddOpenRouterModel {...props} align="start" />
    </div>
  );
}

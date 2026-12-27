import { DefaultPicker } from './DefaultPicker';
import { EveryPairMap } from './EveryPairMap';
import { ModelCards } from './ModelCards';
import { NoModels } from './NoModels';
import { PairsTable } from './PairsTable';
import type { AdminTranslationsPartProps } from './types';

// The Models and pairs tab: the model cards and the default, the pair overrides, then every pair at a glance. Each part
// gets the page's props as they are. With no models in the server config there is nothing to pick, so the tab only
// says where models come from.
export function ModelsTab(props: AdminTranslationsPartProps) {
  if (props.view.models.length === 0) {
    return <NoModels {...props} />;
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

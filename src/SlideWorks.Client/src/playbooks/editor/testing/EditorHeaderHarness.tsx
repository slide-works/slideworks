import { LocationProbe } from '../../../test-support/LocationProbe';
import type { PlaybookEditorView } from '../../types';
import { EditorHeader } from '../EditorHeader';
import { ReadOnlyBanner } from '../ReadOnlyBanner';

// Component tests only: the header and the banner where the editor mounts them, with the router's location (the CT host
// provides the router).
export function EditorHeaderHarness({ view }: { view: PlaybookEditorView }) {
  return (
    <LocationProbe>
      <EditorHeader view={view} onSharingSaved={() => undefined} />
      <ReadOnlyBanner view={view} />
    </LocationProbe>
  );
}

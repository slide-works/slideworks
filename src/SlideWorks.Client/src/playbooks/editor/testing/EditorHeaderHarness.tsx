import { useState } from 'react';
import { LocationProbe } from '../../../test-support/LocationProbe';
import type { PlaybookEditorView } from '../../types';
import { EditorHeader } from '../EditorHeader';
import { ReadOnlyBanner } from '../ReadOnlyBanner';

// Component tests only: the header and the banner where the editor mounts them, with the router's location (the CT host
// provides the router) and a count of Share clicks.
export function EditorHeaderHarness({ view }: { view: PlaybookEditorView }) {
  const [shares, setShares] = useState(0);
  return (
    <LocationProbe>
      <EditorHeader view={view} onShare={() => setShares((n) => n + 1)} />
      {!view.canEdit && <ReadOnlyBanner view={view} />}
      <output data-testid="harness-shares">{shares}</output>
    </LocationProbe>
  );
}

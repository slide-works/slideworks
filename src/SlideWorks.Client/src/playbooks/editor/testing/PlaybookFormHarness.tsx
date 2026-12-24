import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LocationProbe } from '../../../test-support/LocationProbe';
import type { PlaybookEditorView } from '../../types';
import { PlaybookForm } from '../PlaybookForm';

// Component tests only: the form where the editor mounts it, with the router's location (the CT host provides the router)
const NONE_PUBLISHED: ReadonlySet<string> = new Set();

// and the revision of the view it was last handed.
export function PlaybookFormHarness({ view, isNew }: { view: PlaybookEditorView; isNew: boolean }) {
  const [current, setCurrent] = useState(view);
  const carried = useLocation().state as unknown;
  return (
    <LocationProbe>
      <PlaybookForm
        view={current}
        isNew={isNew}
        publicPages={NONE_PUBLISHED}
        onSaved={setCurrent}
      />
      <output data-testid="harness-revision">{current.revision}</output>
      <output data-testid="harness-state">{JSON.stringify(carried)}</output>
    </LocationProbe>
  );
}

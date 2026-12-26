import { Fragment } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LocationProbe } from '../../../test-support/LocationProbe';
import { Revisit } from '../../../test-support/Revisit';
import { PlaybookEditor } from '../PlaybookEditor';

// Component tests only: the editor at /playbooks/:id, as AppRoutes mounts it, with the router's location beside it.
export function PlaybookEditorHarness({ revisit }: { revisit?: boolean }) {
  const Around = revisit ? Revisit : Fragment;
  return (
    <LocationProbe>
      <Around>
        <Routes>
          <Route path="/playbooks/:id" element={<PlaybookEditor />} />
          <Route path="/away" element={<p>elsewhere</p>} />
        </Routes>
      </Around>
    </LocationProbe>
  );
}

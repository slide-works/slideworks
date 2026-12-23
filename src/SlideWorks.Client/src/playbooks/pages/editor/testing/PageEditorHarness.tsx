import { Navigate, Route, Routes } from 'react-router-dom';
import { LocationProbe } from '../../../../test-support/LocationProbe';
import { PageEditor } from '../../PageEditor';

// Component tests only: the editor on its two routes (the spec's hooksConfig route picks which), with the router's location
// shown beside it. The route /arrive opens the new page form with `state`, as another screen's navigate does.
export function PageEditorHarness({ state }: { state?: unknown }) {
  return (
    <LocationProbe>
      <Routes>
        <Route path="/playbooks/pages/new" element={<PageEditor />} />
        <Route path="/playbooks/pages/:id" element={<PageEditor />} />
        <Route
          path="/arrive"
          element={<Navigate to="/playbooks/pages/new" replace state={state} />}
        />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </LocationProbe>
  );
}

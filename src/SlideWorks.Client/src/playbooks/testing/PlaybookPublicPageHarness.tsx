import { Route, Routes } from 'react-router-dom';
import { LocationProbe } from '../../test-support/LocationProbe';
import { PlaybookPublicPage } from '../PlaybookPublicPage';

// Component tests only: the page on its route, with the router's location shown beside it.
export function PlaybookPublicPageHarness() {
  return (
    <LocationProbe>
      <Routes>
        <Route path="/pb/:id" element={<PlaybookPublicPage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </LocationProbe>
  );
}

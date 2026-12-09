import { LocationProbe } from '../../../test-support/LocationProbe';
import { PlaybooksPage } from '../../PlaybooksPage';

// Component tests only: the page with the router's location beside it (the CT host provides the router).
export function PlaybooksPageHarness() {
  return (
    <LocationProbe>
      <PlaybooksPage />
    </LocationProbe>
  );
}

import { useRoutes } from 'react-router-dom';
import { Shell } from '../../../Shell';
import { me } from '../../../test-support/fixtures/screens';
import { BarHarness } from './BarHarness';

// Component tests only: the bar on a page inside the app's header, as an editor shows it.
export function ShellBarHarness() {
  return useRoutes([
    { element: <Shell me={me} />, children: [{ path: '*', element: <BarHarness /> }] },
  ]);
}

import type { Wheel } from '../types';
import { GUEST_WHEEL_TEST_IDS as IDS } from './testIds';
import { useWheelAnnouncement } from './useWheelAnnouncement';

// Read politely, once for a spin. Mount it outside anything a tab or a sideways phone can hide, and keep it mounted
// without a wheel, so that a spin it watched is forgotten when the slide moves on.
export function WheelAnnouncement({ wheel, slide }: { wheel?: Wheel; slide?: number }) {
  const words = useWheelAnnouncement(wheel, slide);
  if (!wheel) return null;
  return (
    <p role="status" data-testid={IDS.announce} className="sr-only">
      {words}
    </p>
  );
}

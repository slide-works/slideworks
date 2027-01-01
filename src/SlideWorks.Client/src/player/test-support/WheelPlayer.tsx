import type { ComponentProps } from 'react';
import { LAYOUTS } from '../../slides/layouts';
import { AudienceFollower } from '../AudienceFollower';
import { Player } from '../Player';
import { StandInWheelLayout } from './StandInWheelLayout';

// Test only: the players with the wheel layout swapped for StandInWheelLayout. The swap is made on the registry object
// at runtime, inside the CT page that mounts one of these; the registry's source is untouched.
LAYOUTS.wheel = StandInWheelLayout;

export function WheelPlayer(props: ComponentProps<typeof Player>) {
  return <Player {...props} />;
}

export function WheelFollower(props: ComponentProps<typeof AudienceFollower>) {
  return <AudienceFollower {...props} />;
}

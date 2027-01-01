import { useContext } from 'react';
import type { Wheel } from './types';
import { SlideWheelContext, WheelSourceContext } from './WheelSource';

// The live wheel of the slide being drawn, or null: the only way a slide reads it (C7). A presenter's wheel is this
// slide's when it has the slide's key. A guest's has no key, as a guest's slide has none, and always matches.
export function useSlideWheel(): Wheel | null {
  const { wheel: own, still } = useContext(SlideWheelContext);
  const wheel = useContext(WheelSourceContext)?.wheel;
  if (still || !wheel) return null;
  return wheel.key === undefined || wheel.key === own?.key ? wheel : null;
}

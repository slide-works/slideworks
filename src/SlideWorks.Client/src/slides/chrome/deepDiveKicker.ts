import { createContext } from 'react';

// Set by the frame of a deep-dive slide. A kicker draws the pill on its own line and claims it here, and the frame
// then leaves out its own; the claim is released through the function it returns. Without a kicker the frame draws it.
export const DeepDiveKickerContext = createContext<(() => () => void) | null>(null);

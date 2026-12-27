import { createContext } from 'react';

// Whether the quiz's buttons take no press for a moment, after a press or after the quiz has moved. The buttons say so
// (aria-disabled) without dimming: only a call on its way dims them.
export const QuizHeldContext = createContext(false);

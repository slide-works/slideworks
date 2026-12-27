import { createContext } from 'react';

// On a tablet, the panel's foot, where a stage's buttons are drawn: null until it is there. Undefined: draw them in place.
export const QuizFootContext = createContext<HTMLElement | null | undefined>(undefined);

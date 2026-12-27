import { createContext } from 'react';

// True over a slide that is drawn as without live data though the deck is live: the presenter's private Next preview,
// and a phone's mirror once the question on screen has opened (its slots are blank before).
export const UnliveQuizContext = createContext(false);

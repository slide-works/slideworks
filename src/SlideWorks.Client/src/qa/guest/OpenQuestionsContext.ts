import { createContext } from 'react';

// Opens the Questions tab, for the card under a Q&A slide; null where the room can't ask (GuestTabs provides it).
export const OpenQuestionsContext = createContext<(() => void) | null>(null);

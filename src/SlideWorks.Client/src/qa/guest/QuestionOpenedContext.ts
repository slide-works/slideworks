import { createContext } from 'react';

// Whether the poll that opened while the guest was elsewhere is a question to answer (its activity has an `ask`), so the
// banner and the sheet's announcement word it as one. GuestTabs provides it.
export const QuestionOpenedContext = createContext(false);

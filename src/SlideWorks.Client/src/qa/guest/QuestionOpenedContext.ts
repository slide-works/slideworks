import { createContext } from 'react';

// What opened while the guest was elsewhere, so the banner and the sheet's announcement word it: true for a question to
// answer (its activity has an `ask`), 'quiz' for a quiz (it has a `quiz`), false for a poll. GuestTabs provides it.
export const QuestionOpenedContext = createContext<boolean | 'quiz'>(false);

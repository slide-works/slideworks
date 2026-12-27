// The quiz layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

export type QuizKind = 'pick' | 'true-false';

// One question of a quiz. `kind` is 'pick' when left out. A pick has 2 to 4 `options`; a true-false
// has none, as its answers are words of the app. `leaderboard` shows one after this question. Which
// answer is correct is never a slot.
export type QuizQuestion = {
  question: string;
  kind?: QuizKind;
  options?: string[];
  leaderboard?: boolean;
};

// The quiz slide's slots: its title and 1 to 20 questions.
export type QuizSlots = { title: string; questions: QuizQuestion[] };

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = ['title', 'questions'] as const satisfies readonly (keyof QuizSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<QuizSlots, typeof KEYS>>;

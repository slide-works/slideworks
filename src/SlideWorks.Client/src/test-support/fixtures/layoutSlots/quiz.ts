import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { QuizSlots } from '../../../slides/slots/quiz';

// One valid quiz slide's slots.
export const SLOTS: QuizSlots = {
  title: 'On-call basics: what did you learn?',
  questions: [
    {
      question: 'Who do you page first?',
      kind: 'pick',
      options: ['The primary on call', 'The whole team', 'Nobody'],
      leaderboard: true,
    },
    { question: 'An incident ends when the alert stops.', kind: 'true-false' },
  ],
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = ['title', 'questions'] as const satisfies readonly RequiredKey<QuizSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<QuizSlots, typeof REQUIRED>>;

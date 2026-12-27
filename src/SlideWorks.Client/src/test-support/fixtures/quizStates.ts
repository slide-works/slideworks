// SW-11's quiz samples (C8, C10, C14) as typed fixtures, from src/contracts/screens/quiz.json and quiz-results.json: one
// entry per state, each the same moment as a phone is sent it, as it reads it and as the presenter has it. Each call
// returns a fresh copy, so a test may change its own. quizStates.test.ts checks them.
import resultsJson from '@contracts/screens/quiz-results.json' with { type: 'json' };
import quizJson from '@contracts/screens/quiz.json' with { type: 'json' };
import type { RelayedAudienceState } from '@slideworks/core/realtime/relayedEvent';
import type {
  AnswerRequest,
  GuestPollView,
  MyAnswer,
  PollActivity,
  PollControlView,
  StaleAnswer,
} from '../../polls/types';
import type { QuizResults, QuizResultsList } from '../../quiz/types';

export type QuizSample = keyof typeof quizJson.states;

export const QUIZ_SAMPLES = Object.keys(quizJson.states) as QuizSample[];

type State = {
  audienceState: RelayedAudienceState & { activity: PollActivity };
  guestView: GuestPollView;
  pollControl: { type: 'pollControl'; control: PollControlView };
};

// A JSON import types each state on its own, so tsc can't check them as one type; the test checks their keys.
const state = (sample: QuizSample) => structuredClone(quizJson.states[sample]) as unknown as State;

// The whole audienceState event a phone is sent, its quiz's slots included.
export function quizAudienceState(sample: QuizSample = 'open'): State['audienceState'] {
  return state(sample).audienceState;
}

export function quizActivity(
  sample: QuizSample = 'open',
  overrides: Partial<PollActivity> = {},
): PollActivity {
  return { ...state(sample).audienceState.activity, ...overrides };
}

// GET /api/join/{code}/poll.
export function quizGuestView(
  sample: QuizSample = 'open',
  overrides: Partial<GuestPollView> = {},
): GuestPollView {
  return { ...state(sample).guestView, ...overrides };
}

// The presenter's and the big screen's view.
export function quizControlView(
  sample: QuizSample = 'open',
  overrides: Partial<PollControlView> = {},
): PollControlView {
  return { ...state(sample).pollControl.control, ...overrides };
}

// PUT /api/join/{code}/poll/answer on a quiz: the body, the 200 and the 409 of a late answer.
export function quizAnswer(): { request: AnswerRequest; accepted: MyAnswer; late: StaleAnswer } {
  return structuredClone(quizJson.answer) as unknown as ReturnType<typeof quizAnswer>;
}

export function quizResultsList(): QuizResultsList {
  return structuredClone(resultsJson.list);
}

export function quizResults(): QuizResults {
  return structuredClone(resultsJson.run) as QuizResults;
}

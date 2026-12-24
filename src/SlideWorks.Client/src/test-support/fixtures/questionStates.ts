// SW-10's question samples (C5) as typed fixtures, built from src/contracts/screens/questions.json: one entry per type,
// and one for a ranking that looks for a winner. The scales entry also has a tally with its results hidden. Each call returns a fresh copy, so a test may change its own.
// questionStates.test.ts checks the exact key sets and the values.
import questionsJson from '@contracts/screens/questions.json' with { type: 'json' };
import type { DeckPrintPoll } from '../../api/types';
import type {
  GuestPollView,
  MyAnswer,
  PollActivity,
  PollControlView,
  PollTally,
} from '../../polls/types';
import type { QuestionAnswerRequest } from '../../polls/guest/pollApi';
import type { Widen } from './widen';

export type QuestionSample = keyof typeof questionsJson;

type Messages = {
  activity: PollActivity;
  control: PollControlView;
  tally: PollTally;
  answer: { request: QuestionAnswerRequest; accepted: MyAnswer };
  guestView: GuestPollView;
  print: DeckPrintPoll;
};

// A JSON import makes one union of the types' `ask` and `results`, so tsc checks everything around them here and the
// test checks them.
type Untyped<T> = Omit<T, 'ask' | 'results'>;
const SAMPLES = questionsJson satisfies Record<
  QuestionSample,
  {
    activity: Widen<Untyped<PollActivity>>;
    control: Widen<Untyped<PollControlView>>;
    tally: Widen<PollTally>;
    answer: Widen<Messages['answer']>;
    print: Widen<Untyped<DeckPrintPoll>>;
  }
>;

const copy = <K extends keyof Messages>(sample: QuestionSample, message: K) =>
  structuredClone(SAMPLES[sample][message]) as unknown as Messages[K];

// audienceState.activity for a question, open.
export function questionActivity(
  sample: QuestionSample = 'scales',
  overrides: Partial<PollActivity> = {},
): PollActivity {
  return { ...copy(sample, 'activity'), ...overrides };
}

// The presenter's view, open, with results.
export function questionControlView(
  sample: QuestionSample = 'scales',
  overrides: Partial<PollControlView> = {},
): PollControlView {
  return { ...copy(sample, 'control'), ...overrides };
}

// The tally a phone that may see results gets.
export function questionTally(
  sample: QuestionSample = 'scales',
  overrides: Partial<PollTally> = {},
): PollTally {
  return { ...copy(sample, 'tally'), ...overrides };
}

// The tally a phone gets while it may not see results: room is null.
export function questionHiddenTally(): PollTally {
  return structuredClone(SAMPLES.scales.hiddenTally) as PollTally;
}

// PUT /api/join/{code}/poll/answer: the body and the 200.
export function questionAnswer(sample: QuestionSample = 'scales'): Messages['answer'] {
  return copy(sample, 'answer');
}

// GET /api/join/{code}/poll for a guest who has answered.
export function questionGuestView(sample: QuestionSample = 'scales'): GuestPollView {
  return copy(sample, 'guestView');
}

// The slide's entry in the print view's polls, closed, with results.
export function questionPrint(sample: QuestionSample = 'scales'): DeckPrintPoll {
  return copy(sample, 'print');
}

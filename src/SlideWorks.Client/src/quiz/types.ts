// SW-11's quiz shapes (C8, C10, C14), mirroring src/contracts/screens/quiz.json and quiz-results.json and the C# records
// in Features/Quiz/Contracts. quizStates.test.ts round-trips each sample. Picks are 0-based, `correct` and `question`
// are 1-based. The `quiz` field is on PollActivity, PollControlView and GuestPollView (polls/types.ts).

export type QuizScoring = 'speed' | 'accuracy';

export type QuizQuestionKind = 'pick' | 'true-false';

// Which screen of the quiz the presenter is on.
export type QuizStage = 'start' | 'question' | 'board' | 'winners';

// Where the question on screen is; null outside the question stage.
export type QuizPhase = 'waiting' | 'ready' | 'open' | 'closed' | 'shown';

// PollActivity.quiz: what everyone in the room may know. A true-false question's options are two empty strings, and the
// reader's words for True and False go in them. `opensInMs` is there only while ready and counts from `now`, the moment
// of sending by the server's clock.
export type QuizActivity = {
  run: string;
  stage: QuizStage;
  scoring: QuizScoring;
  // Seconds.
  limit: number;
  // The number of questions.
  of: number;
  question: number | null;
  kind: QuizQuestionKind | null;
  phase: QuizPhase | null;
  opensInMs: number | null;
  // The winners' places shown, 0 to 3.
  revealed: number;
  now: number;
};

// A guest's answer to the question on screen.
export type QuizAnswer = {
  // 0-based: the first option is 0.
  pick: number;
  elapsedMs: number;
};

// GuestPollView.quiz: this guest's own part. `name` is null until they have one, and `fromQuestion` with it. `of` is the
// number of players. The standing (`points`, `place`, `moved`, `right`, `timeMs`, `gained`) is null until the guest may
// know it.
export type QuizGuest = {
  name: string | null;
  assigned: boolean;
  renamed: boolean;
  fromQuestion: number | null;
  points: number | null;
  place: number | null;
  of: number;
  moved: number | null;
  right: number | null;
  timeMs: number | null;
  gained: number | null;
  answer: QuizAnswer | null;
};

// One player on a board or the podium. `moved` is null after the first question.
export type QuizRow = {
  player: string;
  name: string;
  points: number;
  right: number;
  timeMs: number;
  place: number;
  moved: number | null;
};

export type QuizBoard = { after: number; rows: QuizRow[]; climber: QuizRow | null };

// `sharedFirst` is how many players share first place (1 when one has it alone); `tiedMore` how many others share the
// third row's place.
export type QuizPodium = { rows: QuizRow[]; tiedMore: number; sharedFirst: number };

// PollControlView.quiz: for the presenter and the big screen. `podium` is null on a winners step when nobody scored.
export type QuizControl = Omit<QuizActivity, 'revealed'> & {
  step: number;
  // Players with a name, guests in the session, and players in the run.
  ready: number;
  joined: number;
  playing: number;
  // The newest 21 names, newest first.
  wall: string[];
  // 1-based: the first option is 1.
  correct: number | null;
  gotRight: number | null;
  board: QuizBoard | null;
  podium: QuizPodium | null;
  revealed: number;
  // The points between first and second.
  lead: number | null;
};

// GET /api/decks/{id}/quiz-results: each played quiz of each session, newest first. `playedOn` is the date and time of day, ready to show.
export type QuizResultsList = { sessions: { run: string; title: string; playedOn: string }[] };

// A player's answer to one question; `pick` and `elapsedMs` are null when they sent none.
export type QuizResultsAnswer = {
  // 0-based: the first option is 0.
  pick: number | null;
  right: boolean;
  elapsedMs: number | null;
};

// GET /api/decks/{id}/quiz-results/{run}: who picked what.
export type QuizResults = {
  title: string;
  playedOn: string;
  scoring: QuizScoring;
  questions: {
    question: string;
    options: string[];
    // 1-based: the first option is 1.
    correct: number;
    counts: number[];
  }[];
  people: {
    name: string;
    place: number;
    points: number;
    timeMs: number;
    answers: QuizResultsAnswer[];
  }[];
};

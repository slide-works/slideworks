import { createContext, useContext, type ReactNode } from 'react';
import type { RoomEvent } from '../openResponses/useOpenResponse';
import type { QuickControl } from '../quickPolls/types';
import type { PollControlView, PollPhase, PollPick } from '../polls/types';
import { answerShown, roomQuizOf, type RoomQuiz } from '../quiz/slides/roomQuiz';
import type { QuestionAsk, QuestionResults } from '../questions/types';
import type { RoundClock } from '../time/types';
import { useSlideNumber } from './slideNumber';

// What the poll slide draws live on the big screen (SW-6 V7). Frozen after wave 0.1: the real provider
// (PollScreenLive) and the fixture provider (PollScreenFixture) both give this shape.
export type PollScreen = {
  phase: PollPhase;
  // The round's number; in draft, the number it gets when opened.
  number: number;
  answered: number;
  // One count per option while the room sees them, else null: the slide then hatches the tracks and says when the
  // results show.
  counts: number[] | null;
  answerShown: boolean;
  // The 1-based correct option once the answer is shown, else null.
  correct: number | null;
  // A guess's real number once it is shown, else left off (SW-10).
  answer?: number;
  // How many picks a guest makes ("Poll · Pick up to 2"), and the note that percentages can add up to more than 100.
  pick: PollPick;
  max: number | null;
  answers?: 'choice' | 'text' | 'cloud';
  replies?: string[] | null;
  words?: { text: string; count: number }[] | null;
  // On a question's slide only (SW-10): what it asks, and its results while the room sees them. Left off a poll.
  ask?: QuestionAsk;
  results?: QuestionResults;
  // Only while the round is open with a time limit: the slide then draws the ring.
  clock?: RoundClock;
  // On a quiz slide only (SW-11): the quiz as the room may see it, its arrival stamp included.
  quiz?: RoomQuiz;
  // On a quick poll only (SW-619), over whatever slide the presenter is on. Its question is "" when none was typed.
  quick?: Pick<QuickControl, 'preset' | 'typed' | 'small'> & {
    question: string;
    options: string[];
    // On a word cloud or short text only: its words or answers, hidden ones left out.
    open?: RoomEvent;
  };
};

// What a provider gives: the live screen of one poll slide, the one the presenter is on, by its 1-based number. Every
// other slide reads null.
export type PollScreenSource = { slide: number; screen: PollScreen } | null;

const PollScreenContext = createContext<PollScreenSource>(null);

// What the provider above gives, whatever slide it is for: for a provider that draws over it (a quick word cloud).
export function usePollScreenSource(): PollScreenSource {
  return useContext(PollScreenContext);
}

export function PollScreenProvider({
  source,
  children,
}: {
  source: PollScreenSource;
  children: ReactNode;
}) {
  return <PollScreenContext value={source}>{children}</PollScreenContext>;
}

// The live screen of the poll slide being rendered, or null for "no live data": the slide then draws the question, the
// options and empty tracks. Null outside a provider (the deck page, RenderPage, preview_deck, a viewer who can't
// present the deck), on a slide the provider isn't for, and outside a slide.
export function usePollScreen(): PollScreen | null {
  const source = useContext(PollScreenContext);
  const slide = useSlideNumber();
  return source !== null && source.slide === slide ? source.screen : null;
}

// The big screen's view of the presenter's poll view. Counts and a question's results only while the room sees them,
// and the correct option only once the answer is shown: the room watches this screen.
export function pollScreenOf(control: PollControlView): PollScreenSource {
  if (control.quiz) return quizScreenOf(control, control.quiz);
  return {
    slide: control.slide,
    screen: {
      phase: control.phase,
      number: control.number,
      answered: control.answered,
      counts: control.roomSeesCounts ? control.counts : null,
      answerShown: control.answerShown,
      correct: control.answerShown ? control.settings.correct : null,
      ...(control.answerShown && control.settings.answer !== undefined
        ? { answer: control.settings.answer }
        : {}),
      pick: control.settings.pick,
      max: control.settings.max,
      answers: control.settings.answers,
      replies: control.roomSeesCounts ? (control.replies ?? null) : null,
      words: control.roomSeesCounts ? (control.words ?? null) : null,
      ...(control.ask ? { ask: control.ask } : {}),
      ...(control.roomSeesCounts && control.results ? { results: control.results } : {}),
      ...(control.clock ? { clock: control.clock } : {}),
      ...(control.quick && !control.quick.dismissed
        ? {
            quick: {
              preset: control.quick.preset,
              typed: control.quick.typed,
              small: control.quick.small,
              question: control.question,
              options: control.options,
            },
          }
        : {}),
    },
  };
}

// A quiz's counts show once its answer is shown, whatever the poll's own fields say, and its correct option travels in
// `quiz` alone.
function quizScreenOf(
  control: PollControlView,
  quiz: NonNullable<PollControlView['quiz']>,
): PollScreenSource {
  return {
    slide: control.slide,
    screen: {
      phase: control.phase,
      number: control.number,
      answered: control.answered,
      counts: answerShown(quiz) ? control.counts : null,
      answerShown: answerShown(quiz),
      correct: null,
      pick: control.settings.pick,
      max: control.settings.max,
      ...(control.clock ? { clock: control.clock } : {}),
      quiz: roomQuizOf(quiz),
    },
  };
}

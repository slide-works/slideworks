import { createContext, useContext } from 'react';
import type { PollControlView } from '../../polls/types';
import type { QuizStep } from '../quizSteps';

// What the quiz's panel and strip need from the page that holds them: the presenter's slide, its steps when it is a
// quiz of ours (else empty), and a move to one of its steps.
export type QuizShow = {
  slide: number;
  // The presentation's step on that slide.
  step: number;
  steps: QuizStep[];
  toStep(step: number): void;
  // Whether the speaker left the remote's quiz strip open. Each slide may mount the strip anew, so it is kept here.
  stripOpen: boolean;
  keepStripOpen(open: boolean): void;
};

export const QuizShowContext = createContext<QuizShow | null>(null);

// Whether the slide's view is a quiz's. A quiz with no live session or no run yet is a draft view without `quiz`, so
// the slide itself says so too: it must not get the poll's buttons.
export function useIsQuizView(control: PollControlView | null): boolean {
  const show = useContext(QuizShowContext);
  if (control === null) return false;
  return control.quiz !== undefined || (show?.slide === control.slide && show.steps.length > 0);
}

export function useQuizShow(): QuizShow {
  const show = useContext(QuizShowContext);
  if (show === null) throw new Error('The quiz panel and strip need a QuizShowProvider');
  return show;
}

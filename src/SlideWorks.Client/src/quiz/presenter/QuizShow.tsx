import { useMemo, useState, type ReactNode } from 'react';
import type { PresenterSlide } from '../../api/types';
import { quizSteps } from '../quizSteps';
import { quizStepAt } from '../slides/stage';
import { QuizShowContext, type QuizShow } from './QuizShowContext';

// Gives the quiz's panel or strip the presenter's slide, from the presenter view and the presentation's state.
export function QuizShowProvider({
  slides,
  slide,
  step,
  toStep,
  children,
}: {
  slides: readonly PresenterSlide[];
  // 1-based.
  slide: number;
  step: number;
  toStep(step: number): void;
  children: ReactNode;
}) {
  const shown = slides[slide - 1];
  // A template's own quiz layout has no steps of ours and never runs.
  const steps = useMemo(
    () =>
      shown?.layout === 'quiz' && quizStepAt(shown.slots, 0) !== null ? quizSteps(shown.slots) : [],
    [shown],
  );
  const [stripOpen, keepStripOpen] = useState(false);
  const value: QuizShow = { slide, step, steps, toStep, stripOpen, keepStripOpen };
  return <QuizShowContext value={value}>{children}</QuizShowContext>;
}

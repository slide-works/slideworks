import sample from '@contracts/quiz-steps.json';
import { describe, expect, it } from 'vitest';
import type { QuizSlots } from '../slides/slots';
import { quizSteps } from './quizSteps';

describe('quizSteps', () => {
  it('has samples', () => {
    expect(sample.cases.length).toBeGreaterThan(5);
  });

  it.each(sample.cases)('gives the sample steps: $name', ({ slots, steps }) => {
    expect(quizSteps(slots as unknown as QuizSlots)).toEqual(steps);
  });
});

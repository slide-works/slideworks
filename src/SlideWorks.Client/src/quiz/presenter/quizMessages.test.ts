import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { quizActionFailed } from './quizMessages';

describe('quizActionFailed', () => {
  it('QuizActionFailed_WhenTheQuizHadMoved_Should_SayNothing', () => {
    expect(quizActionFailed('start', new ApiError('wrong_phase', 409))).toBeNull();
  });

  it('QuizActionFailed_WhenRefusedOtherwise_Should_SayASentenceAndNoCode', () => {
    expect(quizActionFailed('start', new ApiError('not_live', 409))).toBe(
      'Go live to run the quiz.',
    );
    expect(quizActionFailed('rename', new ApiError('boom', 500))).toBe(
      "Couldn't remove the name. Check your connection and try again.",
    );
  });
});

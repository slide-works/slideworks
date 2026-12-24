import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { inQuestionWords, pollActionFailed } from '../../polls/presenter/pollMessages';
import { POLL_REFUSALS } from '../../polls/types';
import { questionSettings } from './questionWords';

describe('questionSettings', () => {
  it('questionSettings_WhenEachType_ShouldSayItsOwnSetting', () => {
    const scales = { type: 'scales', min: 0, max: 9, minLabel: null, maxLabel: null } as const;
    expect(questionSettings(scales, 4)).toBe('0 to 9');
    expect(questionSettings({ type: 'ranking', find: 'order' }, 5)).toBe('Rank all 5');
    expect(questionSettings({ type: 'ranking', find: 'winner' }, 5)).toBe('Find one winner');
    expect(questionSettings({ type: 'points', voting: 'points' }, 4)).toBe('100 points');
    expect(questionSettings({ type: 'points', voting: 'quadratic' }, 4)).toBe('Quadratic voting');
  });
});

describe('inQuestionWords', () => {
  it('inQuestionWords_WhenAnyRefusal_ShouldNotSayPoll', () => {
    for (const code of POLL_REFUSALS.filter((code) => code !== 'another_poll_open')) {
      const message = pollActionFailed('open', new ApiError(code, 409));
      expect(inQuestionWords(message)).not.toMatch(/poll/i);
    }
    expect(inQuestionWords(pollActionFailed('close', new ApiError('forbidden', 403)))).toBe(
      "Couldn't close the question. Only people who can present this deck can run its questions.",
    );
  });

  it('inQuestionWords_WhenAnotherSlideIsOpen_ShouldNameEitherKind', () => {
    const message = pollActionFailed('open', new ApiError('another_poll_open', 409));
    expect(inQuestionWords(message)).toBe(
      'A question or poll on another slide is still open. Close it first, then open this one.',
    );
  });
});

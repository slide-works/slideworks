import type { FC } from 'react';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import type { ScalesAsk } from '../../questions/types';
import { QuickRatingNumberCard } from './QuickRatingNumberCard';
import { QuickStars } from './QuickStars';
import { QUICK_CARD_TEST_IDS } from './testIds';

// A quick rating's card: a tap on a star sends it, and another star changes it while the poll is open.
export const QuickRatingBody: FC<QuestionCardProps> = (card) => {
  const { view, onEdit, onChange, onSend } = card;
  const { activity, mine, state } = view;
  const { min, max } = activity.ask as ScalesAsk;
  const open = activity.phase === 'open';
  // A closed poll shows the answer that counts, never one that did not go.
  const value = (open ? view.draft[0] : mine?.values[0]) ?? null;
  // The session locks a sent answer, so it is unlocked first. It takes none of this while a send is out.
  const pick = (star: number) => {
    onEdit();
    onChange([star]);
    onSend();
  };
  return (
    <QuickRatingNumberCard {...card} testId={QUICK_CARD_TEST_IDS.rating} sends={false}>
      {(questionId) => (
        <QuickStars
          questionId={questionId}
          min={min}
          max={max}
          value={value}
          off={!open || state === 'loading'}
          onPick={pick}
        />
      )}
    </QuickRatingNumberCard>
  );
};

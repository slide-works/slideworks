import type { FC } from 'react';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import type { GuessAsk } from '../../questions/types';
import { QuickNumberField } from './QuickNumberField';
import { QuickRatingNumberCard } from './QuickRatingNumberCard';
import { QUICK_CARD_TEST_IDS } from './testIds';

const NONE = [null] as const;

// A quick number's card: the guest types a whole number in range and sends it, and can change it while the poll is open.
export const QuickNumberBody: FC<QuestionCardProps> = (card) => {
  const { view, onChange, onSend } = card;
  const { activity, mine, locked } = view;
  const { lowest, highest } = activity.ask as GuessAsk;
  const open = activity.phase === 'open';
  return (
    <QuickRatingNumberCard {...card} testId={QUICK_CARD_TEST_IDS.number} sends>
      {() => (
        <QuickNumberField
          lowest={lowest}
          highest={highest}
          // A closed poll shows the answer that counts, never one that did not go.
          draft={open ? view.draft : (mine?.values ?? NONE)}
          locked={locked}
          closed={!open}
          onChange={onChange}
          onSend={onSend}
        />
      )}
    </QuickRatingNumberCard>
  );
};

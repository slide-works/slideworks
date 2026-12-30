import type { FC } from 'react';
import type { PollCardProps } from '../../polls/guest/PollAnswerLive';
import { QUICK_CARD_TEST_IDS } from './testIds';

// TODO: mounts only, until the choice body draws the card from these props.
export const QuickChoiceBody: FC<PollCardProps> = () => (
  <div data-testid={QUICK_CARD_TEST_IDS.choice} />
);

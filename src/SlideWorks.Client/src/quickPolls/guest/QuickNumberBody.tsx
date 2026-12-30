import type { FC } from 'react';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import { QUICK_CARD_TEST_IDS } from './testIds';

// TODO: mounts only, until the number body draws the card from these props.
export const QuickNumberBody: FC<QuestionCardProps> = () => (
  <div data-testid={QUICK_CARD_TEST_IDS.number} />
);

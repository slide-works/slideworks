import type { FC } from 'react';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import { QUICK_CARD_TEST_IDS } from './testIds';

// TODO: mounts only, until the rating body draws the card from these props.
export const QuickRatingBody: FC<QuestionCardProps> = () => (
  <div data-testid={QUICK_CARD_TEST_IDS.rating} />
);

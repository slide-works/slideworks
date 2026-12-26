import type { ComponentType } from 'react';
import type { PollScreen } from '../../slides/PollContext';
import type { LayoutName, Slots } from '../../slides/slots';
import { GridBody } from './grid/GridBody';
import { GuessBody } from './guess/GuessBody';
import { PinBody } from './pin/PinBody';
import { PointsBody } from './points/PointsBody';
import { RankingBody } from './ranking/RankingBody';
import { ScalesBody } from './scales/ScalesBody';

// What a question slide's body gets (C7). `screen` is null with no live data. `hidden` is a round that is open while the
// room can't see its results: the tracks are hatched and no number is drawn.
export type QuestionBodyProps<L extends LayoutName> = {
  slots: Slots[L];
  screen: PollScreen | null;
  hidden: boolean;
};

// The body under each question's heading, by layout. A layout with none draws the frame alone.
export const BODIES: { [L in LayoutName]?: ComponentType<QuestionBodyProps<L>> } = {
  scales: ScalesBody,
  ranking: RankingBody,
  points: PointsBody,
  grid: GridBody,
  guess: GuessBody,
  pin: PinBody,
};

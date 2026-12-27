import type { FunctionComponent } from 'react';
import type { MoveNotice } from '../useMoves';

export type SharedNoticeProps = {
  notice: MoveNotice;
  busy: boolean;
  error: string | null;
  undo(): void;
  dismiss(): void;
};

// Says that a move shared a deck, with Undo. Draws nothing yet. The page places it: under the deck's row, and fixed to
// the bottom of a phone.
export const SharedNotice: FunctionComponent<SharedNoticeProps> = () => null;

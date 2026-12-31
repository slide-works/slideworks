import { useLayoutEffect, useRef, useState, type FC } from 'react';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import type { ScalesAsk } from '../../questions/types';
import { QuickRatingNumberCard } from './QuickRatingNumberCard';
import { QuickStars } from './QuickStars';
import { QUICK_CARD_TEST_IDS } from './testIds';

type Picked = { round: string | null; star: number };

// A quick rating's card: a tap on a star sends it, and another star changes it while the poll is open.
export const QuickRatingBody: FC<QuestionCardProps> = (card) => {
  const { view, onEdit, onChange, onSend } = card;
  const { activity, mine, state } = view;
  const { min, max } = activity.ask as ScalesAsk;
  const open = activity.phase === 'open';
  // The last star picked while a send was out. It goes once that send is through, as a choice does; a close or a new
  // round drops it. The ref is what goes, the state is what shows meanwhile.
  const later = useRef<Picked | null>(null);
  const [shown, setShown] = useState<Picked | null>(null);
  const out = state === 'sending' || state === 'loading';
  if (!out && shown !== null) setShown(null);
  const waiting = shown?.round === activity.round ? shown.star : null;
  // A closed poll shows the answer that counts, never one that did not go.
  const value = open ? (waiting ?? view.draft[0] ?? null) : (mine?.values[0] ?? null);

  // The session locks a sent answer, so it is unlocked first.
  const send = (star: number) => {
    onEdit();
    onChange([star]);
    onSend();
  };
  const pick = (star: number) => {
    if (state !== 'sending') return send(star);
    later.current = { round: activity.round, star };
    setShown(later.current);
  };
  useLayoutEffect(() => {
    const next = later.current;
    if (next === null || (open && out)) return;
    later.current = null;
    if (!open || next.round !== activity.round || next.star === view.draft[0]) return;
    // A send that failed, or must be asked about, waits for the guest's button, which then sends this star.
    if (state === 'failed' || state === 'conflict') onChange([next.star]);
    else send(next.star);
  });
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

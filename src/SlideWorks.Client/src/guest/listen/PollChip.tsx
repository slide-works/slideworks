import type { FC } from 'react';
import type { AudienceState } from '../audienceEvents';
import { useT } from '../../i18n/useT';
import { questionOpenChip } from '../../questions/guest/texts';
import { quizOpenChip } from '../../quiz/guest/texts';
import { LISTEN_TEST_IDS as IDS } from './testIds';

type ChipProps = {
  state: AudienceState;
  // A word cloud's or open question's card is open. Its words win: that card is what an upright phone shows.
  cardOpen?: boolean;
};

function useChipWords({ state: { activity }, cardOpen }: ChipProps) {
  const t = useT();
  if (cardOpen) return questionOpenChip(t);
  if (activity?.phase !== 'open') return null;
  if (activity.quiz) return quizOpenChip(t);
  return activity.ask ? questionOpenChip(t) : t('Poll open · turn upright to vote');
}

// The chip's words for a screen reader. The chip itself comes and goes with the tap overlay, so this stays mounted
// while the phone is sideways and the words are read once.
export const PollChipSaid: FC<ChipProps> = (props) => (
  <p role="status" className="sr-only">
    {useChipWords(props)}
  </p>
);

// Over the top of the slide while a poll, question or card is open and the phone is sideways (D27): it is answered
// upright. The words are a question's when the open activity has an `ask`, or for a card, and a quiz's when it has a
// `quiz`. The caller mounts it only in landscape. It centres itself over the slide, or with inRow in the room its row
// leaves it, where another chip shares the top.
export const PollChip: FC<ChipProps & { inRow?: boolean }> = ({ inRow = false, ...props }) => {
  const words = useChipWords(props);
  if (words === null) return null;
  // "Poll open · turn upright to vote": the part before the dot is the bold one, in every language.
  const [what, ...rest] = words.split(' · ');
  return (
    <div
      aria-hidden
      data-testid={IDS.pollChip}
      className={`pointer-events-none ${inRow ? 'mx-auto max-w-[60%] shrink-0' : 'fixed top-2 left-1/2 z-10 -translate-x-1/2'} hidden [@media(orientation:landscape)_and_(max-height:500px)]:inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-(--sw-night-bg,#0b1020)`}
    >
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-blue-600" />
      <span>
        <b className="font-bold">{what}</b>
        {rest.length > 0 && <span className="font-medium"> · {rest.join(' · ')}</span>}
      </span>
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M21 8a9 9 0 0 0-4-4M3 16a9 9 0 0 0 4 4" />
      </svg>
    </div>
  );
};

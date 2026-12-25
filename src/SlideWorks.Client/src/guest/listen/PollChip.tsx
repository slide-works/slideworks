import type { FC } from 'react';
import type { AudienceState } from '../audienceEvents';
import { useT } from '../../i18n/useT';
import { questionOpenChip } from '../../questions/guest/texts';
import { LISTEN_TEST_IDS as IDS } from './testIds';

// Over the top of the slide while a poll or questions are open and the phone is sideways (D27): both are answered
// upright. The words are a question's when the open activity has an `ask`. The caller mounts it only in landscape, and it goes when they close.
export const PollChip: FC<{ state: AudienceState }> = ({ state }) => {
  const t = useT();
  const pollOpen = state.activity?.phase === 'open';
  if (!pollOpen && state.room?.questions !== 'open') return null;
  return (
    <div
      role="status"
      data-testid={IDS.pollChip}
      className="pointer-events-none fixed top-2 hidden [@media(orientation:landscape)_and_(max-height:500px)]:inline-flex left-1/2 z-10 -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-(--sw-night-bg,#0b1020)"
    >
      <span>
        {pollOpen && state.activity?.ask
          ? questionOpenChip(t)
          : t('Poll open · turn upright to vote')}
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

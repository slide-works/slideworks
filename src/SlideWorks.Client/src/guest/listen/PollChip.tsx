import type { FC } from 'react';
import type { AudienceState } from '../audienceEvents';
import { useT } from '../../i18n/useT';
import { questionOpenChip } from '../../questions/guest/texts';
import { LISTEN_TEST_IDS as IDS } from './testIds';

// Over the top of the slide while a poll or question is open and the phone is sideways (D27): it is answered upright.
// The words are a question's when the open activity has an `ask`. The caller mounts it only in landscape.
export const PollChip: FC<{ state: AudienceState }> = ({ state }) => {
  const t = useT();
  if (state.activity?.phase !== 'open') return null;
  // "Poll open · turn upright to vote": the part before the dot is the bold one, in every language.
  const [what, ...rest] = (
    state.activity.ask ? questionOpenChip(t) : t('Poll open · turn upright to vote')
  ).split(' · ');
  return (
    <div
      role="status"
      data-testid={IDS.pollChip}
      className="pointer-events-none fixed top-2 hidden [@media(orientation:landscape)_and_(max-height:500px)]:inline-flex left-1/2 z-10 -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-(--sw-night-bg,#0b1020)"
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

import { useMemo, type ReactNode } from 'react';
import type { CaptionLine, CaptionsState } from '../../captions/types';
import type { GuestView } from '../../guest/guestView';
import { GuestFollowing } from '../../guest/GuestFollowing';
import type { ListenControl } from '../../guest/listen/types';
import type { AudienceStatus } from '../../guest/useAudience';

// The real GuestFollowing with a captions source held in the page, so a component test can pass data only across the
// mount. The real ListenProvider, bridge and mounts sit under it.
export function GuestFollowingHarness({
  view,
  status,
  captionsState,
  lines = [],
  listenOverride,
}: {
  view: GuestView;
  status: AudienceStatus;
  captionsState: CaptionsState;
  lines?: CaptionLine[];
  listenOverride?: Partial<ListenControl>;
}): ReactNode {
  const captions = useMemo(
    () => ({
      subscribe: () => () => undefined,
      latestState: captionsState,
      latestLines: lines,
    }),
    [captionsState, lines],
  );
  return (
    <GuestFollowing
      view={view}
      state={view.state}
      status={status}
      captions={captions}
      setListening={() => Promise.resolve()}
      listenOverride={listenOverride}
    />
  );
}

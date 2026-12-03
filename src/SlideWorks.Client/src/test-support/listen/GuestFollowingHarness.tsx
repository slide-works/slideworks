import { useMemo, useState, type ReactNode } from 'react';
import type { AudienceEvent } from '../../guest/audienceEvents';
import type { CaptionLine, CaptionsState } from '../../captions/types';
import type { GuestView } from '../../guest/guestView';
import { GuestFollowing } from '../../guest/GuestFollowing';
import type { AudienceStatus } from '../../guest/useAudience';
import { FakeScreenLock } from './FakeScreenLock';
import { FakeSpeechEngine } from './FakeSpeechEngine';

// What a test reads on window: the fake seams the page's listen controller was given.
export type GuestFollowingTestHandle = {
  engine: FakeSpeechEngine;
  lock: FakeScreenLock;
  // Pushes an audience event (a caption line) to the page's captions source.
  emit(event: AudienceEvent): void;
};

// The real GuestFollowing with a captions source held in the page, so a component test can pass data only across the
// mount. The real ListenProvider, bridge and mounts sit under it.
export function GuestFollowingHarness({
  view,
  status,
  captionsState,
  lines = [],
}: {
  view: GuestView;
  status: AudienceStatus;
  captionsState: CaptionsState;
  lines?: CaptionLine[];
}): ReactNode {
  const [handlers] = useState(() => new Set<(event: AudienceEvent) => void>());
  const [handle] = useState<GuestFollowingTestHandle>(() => {
    const engine = new FakeSpeechEngine();
    engine.voiceList = [{ id: 'th1', name: 'Kanya', lang: 'th-TH', local: true }];
    const made = {
      engine,
      lock: new FakeScreenLock(),
      emit: (event: AudienceEvent) => handlers.forEach((handler) => handler(event)),
    };
    (window as unknown as { __guestFollowingTest: GuestFollowingTestHandle }).__guestFollowingTest =
      made;
    return made;
  });
  const captions = useMemo(
    () => ({
      subscribe: (handler: (event: AudienceEvent) => void) => {
        handlers.add(handler);
        return () => void handlers.delete(handler);
      },
      latestState: captionsState,
      latestLines: lines,
    }),
    [captionsState, lines, handlers],
  );
  return (
    <GuestFollowing
      view={view}
      state={view.state}
      status={status}
      captions={captions}
      setListening={() => Promise.resolve()}
      engine={handle.engine}
      screenLock={handle.lock}
    />
  );
}

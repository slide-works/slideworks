import type { ReactNode } from 'react';
import { ListenContext, LISTEN_OFF } from '../../guest/listen/useListen';
import type { ListenControl } from '../../guest/listen/types';

// A settable ListenControl for component tests: everything is off unless the test overrides it, and every method is a
// recording no-op.
export function fakeListen(overrides: Partial<ListenControl> = {}): ListenControl {
  return { ...LISTEN_OFF, ...overrides };
}

export function FakeListenProvider({
  overrides,
  children,
}: {
  // Data only, so a component test can pass it across the mount.
  overrides?: Partial<ListenControl>;
  children: ReactNode;
}): ReactNode {
  return <ListenContext value={fakeListen(overrides)}>{children}</ListenContext>;
}

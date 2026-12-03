import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useAppRuntime } from '../platform/appRuntime';
import { createGuestConnection, type GuestConnectionHandle } from './guestConnection';
import type { GuestConnection } from './guestConnection.types';

const GuestConnectionContext = createContext<GuestConnectionHandle | null>(null);

// One GuestConnection per GuestScreen, so per talk code and server: the lobby states, the relay and the listening
// controller all read the same one. It closes when the screen goes.
export function GuestConnectionProvider({
  origin,
  code,
  children,
}: {
  origin: string;
  code: string;
  children: ReactNode;
}) {
  const { guestId } = useAppRuntime();
  const connection = useMemo(
    () => createGuestConnection({ origin, guestId: () => guestId(origin) }),
    [origin, code, guestId],
  );
  useEffect(() => () => connection.stop(), [connection]);
  return (
    <GuestConnectionContext.Provider value={connection}>{children}</GuestConnectionContext.Provider>
  );
}

// The owner's handle: the lobby states set the join view and close the hub when the talk ends.
export function useGuestConnectionHandle(): GuestConnectionHandle {
  const connection = useContext(GuestConnectionContext);
  if (!connection) throw new Error('useGuestConnection needs a GuestConnectionProvider above it.');
  return connection;
}

export function useGuestConnection(): GuestConnection {
  return useGuestConnectionHandle();
}

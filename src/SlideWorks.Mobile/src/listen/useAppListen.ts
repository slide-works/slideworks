import { createContext, useContext } from 'react';
import type { AppListen } from './types';

export const AppListenContext = createContext<AppListen | null>(null);

// The app's listening controller (C9): the Listen sheet, the mini player and the headphones toast read it.
export function useAppListen(): AppListen {
  const listen = useContext(AppListenContext);
  if (!listen) throw new Error('useAppListen needs an AppListenProvider above it.');
  return listen;
}

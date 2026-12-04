import { useSyncExternalStore } from 'react';
import { FULL_SCREEN as LANDSCAPE } from '../layout/guestLayout';

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(LANDSCAPE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

export const useLandscape = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(LANDSCAPE).matches,
    () => false,
  );

import { useSyncExternalStore } from 'react';

// Below Tailwind's md: a phone, where the top bar folds its links into the menu.
const QUERY = '(width < 48rem)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export const useNarrowScreen = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);

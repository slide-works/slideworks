import { useSyncExternalStore } from 'react';

// From this width the folder rail is beside the list, where there is room for it and both tables, and a deck can be
// dragged onto a folder. Below it the rail is a select above the list. It is the app's greatest width (max-w-6xl).
const BESIDE_QUERY = '(width >= 72rem)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(BESIDE_QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export const useBeside = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(BESIDE_QUERY).matches);

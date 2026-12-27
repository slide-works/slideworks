import { useSyncExternalStore } from 'react';

// A touch screen with a short side, either way up. A tablet is not a phone, nor is a small window on a computer. An open
// foldable held sideways, about 500 px high with the browser's bars, is not one either.
export const PHONE_QUERY =
  '(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 480px)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export const usePhone = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches);

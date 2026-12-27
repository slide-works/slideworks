import { useSyncExternalStore } from 'react';

// A touch screen with a short side, either way up. A tablet is not a phone, nor is a small window on a computer.
export const PHONE_QUERY =
  '(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 500px)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export const usePhone = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches);

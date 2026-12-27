import { useSyncExternalStore } from 'react';
import { PHONE_QUERY } from '../../platform/usePhone';

// Who gets the presenter window's touch layout, and the page classes that go with it.

// Which way up a tablet is, or null: a mouse, or a phone that opened the window anyway.
export type PresenterTablet = 'upright' | 'sideways' | null;

const COARSE = '(pointer: coarse)';
const SIDEWAYS = '(orientation: landscape)';

const matches = (query: string) => window.matchMedia(query).matches;

// A tablet is a touch screen that is not a phone, so no size falls between the two.
function read(): PresenterTablet {
  if (!matches(COARSE) || matches(PHONE_QUERY)) return null;
  return matches(SIDEWAYS) ? 'sideways' : 'upright';
}

function subscribe(changed: () => void) {
  const queries = [COARSE, PHONE_QUERY, SIDEWAYS].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener('change', changed);
  return () => {
    for (const query of queries) query.removeEventListener('change', changed);
  };
}

// Follows the screen as it turns or folds.
export const usePresenterTablet = () => useSyncExternalStore(subscribe, read);

const MOUSE_PAGE = 'flex min-h-dvh flex-col bg-[#0a0e16] text-[13px] text-[#e2e8f0] outline-none';
// The page never scrolls: the grid between the bars does.
const TABLET_PAGE =
  'flex h-dvh flex-col overflow-hidden bg-[#0a0e16] text-[13px] text-[#e2e8f0] outline-none';

// The classes of the page's outer element.
export function presenterPageClass(tablet: PresenterTablet): string {
  switch (tablet) {
    case null:
      return MOUSE_PAGE;
    case 'upright':
    case 'sideways':
      return TABLET_PAGE;
  }
}

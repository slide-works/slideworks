// The only media queries for the guest page's layout rules (C5, D1, D2, D10, D14), and the two storage keys. The numbers
// are the shared sizes in @slideworks/core/layout/foldLayout; nothing else writes a query for these rules.

// The phone turned sideways: the page fills the screen and hides its header (as built).
export const FULL_SCREEN = '(orientation: landscape) and (max-height: 500px)';

// Side sheets instead of bottom sheets: both inner screens, tablets, laptops.
export const UNFOLDED = '(min-width: 600px) and (min-height: 600px)';

// The layout switch: the same, on a touch screen no bigger than the foldables' inner screens.
export const SWITCH_SHOWN =
  '(pointer: coarse) and (min-width: 600px) and (min-height: 600px) and (max-width: 1100px) and (max-height: 1100px)';

// Two panes with no pick: held wide and tall enough.
export const TWO_PANES_AUTO =
  '(orientation: landscape) and (min-width: 800px) and (min-height: 501px)';

// localStorage: 'auto' | 'two' | 'one', and '1' once the switch's hint has been dismissed. Kept for every talk.
export const GUEST_LAYOUT_KEY = 'sw-guest-layout';
export const GUEST_LAYOUT_HINT_KEY = 'sw-guest-layout-hint';

// The sizes the foldable layouts share (design D2, D4, D7, D14, D15). Units: dp/pt on native, CSS px on the web (the
// WebView's CSS px is a dp/pt). The web media queries in guest/layout/guestLayout.ts are written from these numbers.

// A window whose short side is at least this wide is unfolded: a foldable's inner screen, a tablet.
export const UNFOLDED_MIN_SIDE = 600;
// A window shorter than this is short (compact parts on phones: Duo cover, Fold cover, iPhone SE).
export const SHORT_MAX_HEIGHT = 800;
// Widest content column on an unfolded screen (Screen's column).
export const COLUMN_MAX_WIDTH = 440;
// Width of the side sheet on an unfolded screen.
export const SIDE_SHEET_WIDTH = 340;
// Width of the guest page's right pane in two panes.
export const GUEST_RIGHT_PANE_WIDTH = 320;
// Narrowest window that shows the guest page in two panes by itself.
export const TWO_PANES_MIN_WIDTH = 800;
// Longest side at which the guest's layout switch is shown.
export const SWITCH_MAX_SIDE = 1100;
// Keypad key size on a short phone screen.
export const KEYPAD_KEY_COMPACT = 44;

// The deck page's slide dialog (pages/deck/SlideDialog and SlidePresent). The acceptance page object Pages/DeckPage.cs
// mirrors them.
export const SLIDE_DIALOG_TEST_IDS = {
  dialog: 'slide-dialog',
  // "Slide 7 of 12"
  title: 'slide-dialog-title',
  slide: 'slide-dialog-slide',
  details: 'slide-dialog-details',
  previous: 'slide-dialog-previous',
  next: 'slide-dialog-next',
  close: 'slide-dialog-close',
  present: 'slide-dialog-present',
  presentMenu: 'slide-dialog-present-menu',
  presentHere: 'slide-dialog-present-here',
  presentFirst: 'slide-dialog-present-first',
  liveHint: 'slide-dialog-live-hint',
} as const;

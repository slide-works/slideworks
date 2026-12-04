// The live subtitles' test ids (SW-884 L10), every one defined up front so the wave-1 tasks never edit this file. The
// acceptance page objects mirror every one; add an id here and there together. A repeated element has one id; tests tell
// instances apart by text. The Speech to text admin tab's ids are in admin/speech/testIds.ts.
export const CAPTIONS_TEST_IDS = {
  // W1: the guest page's subtitles strip.
  guestStrip: 'captions-guest-strip',
  // The strip's header: "Subtitles · translated from {language}" or "Subtitles".
  guestHeader: 'captions-guest-header',
  guestLine: 'captions-guest-line',
  guestPartial: 'captions-guest-partial',
  guestNotTranslated: 'captions-guest-not-translated',
  // Caption debug (an admin switch): the text a translated line came from, beside it.
  guestSource: 'captions-guest-source',
  guestPaused: 'captions-guest-paused',
  guestReconnecting: 'captions-guest-reconnecting',
  // "Subtitles paused": the speaker's phone left the app, or control moved to another phone.
  guestLeftApp: 'captions-guest-left-app',
  guestHandedOver: 'captions-guest-handed-over',
  guestHide: 'captions-guest-hide',
  guestShow: 'captions-guest-show',
  // W2: the presenter window's CC chip and the big screen's captions bar and toggles.
  ccChip: 'captions-cc-chip',
  ccChipState: 'captions-cc-chip-state',
  screenBar: 'captions-screen-bar',
  screenLine: 'captions-screen-line',
  // SW-1260: the line still being spoken, under the last final.
  screenPartial: 'captions-screen-partial',
  // Caption debug: the big screen's side-by-side box, and the text each translated line came from.
  screenDebug: 'captions-screen-debug',
  screenSource: 'captions-screen-source',
  liveChipToggle: 'captions-live-chip-toggle',
  // The big screen's captions language beside the toggle, while captions are on and the deck has translation languages.
  liveChipLanguage: 'captions-live-chip-language',
  // W3: the web phone speaker page's Subtitles sheet and control banner.
  speakerButton: 'captions-speaker-button',
  speakerSheet: 'captions-speaker-sheet',
  speakerStart: 'captions-speaker-start',
  speakerPause: 'captions-speaker-pause',
  speakerHeard: 'captions-speaker-heard',
  speakerTicker: 'captions-speaker-ticker',
  speakerScreenToggle: 'captions-speaker-screen-toggle',
  // W3 (D41): the control banner on a phone that doesn't hold control. The banner holds "{Name} took control"; its name
  // text is the one element with the holder's name; the button takes control back.
  controlBanner: 'captions-control-banner',
  controlBannerName: 'captions-control-banner-name',
  controlTakeControl: 'captions-control-take-control',
  // W3: the pick page's "{Name} is presenting" on a Presenting now row.
  pickInControl: 'captions-pick-in-control',
  // P1: the presenter's phone dialog.
  phoneSignInStep: 'captions-phone-sign-in',
  phoneShowCode: 'captions-phone-show-code',
  phoneQr: 'captions-phone-qr',
  // P1: the stub /app/pair page.
  appPairPage: 'app-pair-page',
  // P2: the speaker view page (/render/:id/speaker) and its two views.
  speakerViewPage: 'speaker-view-page',
  speakerViewCurrent: 'speaker-view-current',
  speakerViewNext: 'speaker-view-next',
} as const;

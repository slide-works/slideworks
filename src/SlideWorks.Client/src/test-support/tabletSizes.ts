// The screens the tablet presenter window is tested at, in px with the browser's bars taken off (SW-2019). Every spec of
// the story takes its sizes from here. Make the screen a touch one with `test.use({ hasTouch: true })`.

// Screens that get the tablet layout.
export const TABLET_SIZES = {
  ipadMiniUpright: { width: 744, height: 1023 },
  ipadMiniSideways: { width: 1133, height: 634 },
  ipad11Upright: { width: 820, height: 1070 },
  ipad11Sideways: { width: 1180, height: 710 },
  ipad13Upright: { width: 1024, height: 1256 },
  ipad13Sideways: { width: 1366, height: 914 },
  ipad13Half: { width: 678, height: 914 },
  androidUpright: { width: 800, height: 1160 },
  androidSideways: { width: 1280, height: 680 },
  fold8Upright: { width: 770, height: 900 },
  fold8Sideways: { width: 1020, height: 650 },
  duoUpright: { width: 626, height: 770 },
  duoSideways: { width: 890, height: 506 },
};

// Screens in the same list that are phones by the rule: they get the remote.
export const PHONE_SIZES = {
  ipad11Half: { width: 590, height: 710 },
  fold8Cover: { width: 475, height: 631 },
  duoCover: { width: 466, height: 558 },
  flip: { width: 360, height: 720 },
  flipHalfOpen: { width: 360, height: 360 },
};

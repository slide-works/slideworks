// The pad guests place things on (questions/guest/pad), mirrored by Pages/PlacePad.cs.
export const PLACE_PAD_TEST_IDS = {
  // The pad and its two sliders
  root: 'place-pad',
  // What takes a finger and doesn't scroll: the box, and at least 44 px each way around a very thin one
  surface: 'place-pad-surface',
  // The box the values are measured on, with the caller's drawing in it
  box: 'place-pad-box',
  across: 'place-pad-across',
  up: 'place-pad-up',
} as const;

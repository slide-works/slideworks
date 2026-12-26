// The test ids of the pin slide's body (SW-10, C7). Pages/PinSlideBody.cs mirrors them; add one there and here
// together.
export const PIN_SLIDE_TEST_IDS = {
  // The slide's picture.
  picture: 'pin-slide-picture',
  // The heat map over the picture. Drawn only with pins to show and once the picture's size is known.
  heat: 'pin-slide-heat',
  // What a screen reader hears after the picture's alt: how many pins, and the busiest part.
  summary: 'pin-slide-summary',
} as const;

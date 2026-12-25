// A pin's input on a guest's phone, mirrored by Pages/GuestPinInput.cs. The pad inside it has its own ids.
export const PIN_INPUT_TEST_IDS = {
  input: 'pin-input',
  // "Tap the picture…", then "Drag the pin…", which sticks to the top of the card
  hint: 'pin-input-hint',
  picture: 'pin-input-picture',
  pin: 'pin-input-pin',
  // The picture's description, when the picture can't be loaded
  alt: 'pin-input-alt',
  // The empty box of a picture that can't be loaded, which takes no tap
  blank: 'pin-input-blank',
} as const;

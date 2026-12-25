// A 2x2 grid's input on a guest's phone, mirrored by Pages/GuestGridInput.cs. The pad inside it has its own ids.
export const GRID_INPUT_TEST_IDS = {
  input: 'grid-input',
  // The number, words and "1 of 4" of the idea being placed, over the pad
  number: 'grid-input-number',
  idea: 'grid-input-idea',
  count: 'grid-input-count',
  previous: 'grid-input-previous',
  next: 'grid-input-next',
  // "Your ideas", over a grid that was sent
  yours: 'grid-input-yours',
  // The idea the sliders stand for on a grid that was sent
  shown: 'grid-input-shown',
  // One per idea placed, on the pad
  mark: 'grid-input-mark',
  // The labels of the two axes' ends, around the pad
  top: 'grid-input-top',
  bottom: 'grid-input-bottom',
  left: 'grid-input-left',
  right: 'grid-input-right',
  // What a screen reader hears when the idea changes
  announce: 'grid-input-announce',
} as const;

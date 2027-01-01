// The test ids of the wheel on a guest's phone. The acceptance page object (Pages/GuestWheel.cs) mirrors every one of
// them; add an id here and there together.
export const GUEST_WHEEL_TEST_IDS = {
  card: 'guest-wheel-card',
  label: 'guest-wheel-label',
  state: 'guest-wheel-state',
  note: 'guest-wheel-note',
  announce: 'guest-wheel-announce',
} as const;

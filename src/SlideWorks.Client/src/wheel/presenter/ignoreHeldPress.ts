import type { KeyboardEvent } from 'react';

// A held Enter or Space is one press (SW-623). When a wheel's button goes and focus moves to another, the key's repeats
// land there: Enter would click it at once, and Space when it is let go. Put this on onKeyDown of what holds the buttons.
export function ignoreHeldPress(event: KeyboardEvent) {
  if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  if (event.target instanceof HTMLButtonElement) event.preventDefault();
}

// What the key C sends (C6): the Start, Pause or Resume of what the presenter's screens show, so it never replaces or
// ends a countdown. Null when there is none to press: no panel, or time's up.
import { presenterView, type PresenterInput } from './presenterView';
import type { CountdownRequest } from './types';

export function countdownKey(input: PresenterInput): CountdownRequest | null {
  const toggle = presenterView(input)?.buttons.find(
    (b) => b.command === 'start' || b.command === 'pause',
  );
  return toggle ? { command: toggle.command, key: toggle.key } : null;
}

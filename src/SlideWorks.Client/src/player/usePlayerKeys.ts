import { useEffect } from 'react';
import { dialogOpen, useTypedSlide } from '../presentation/typedSlide';

export type PlayerKeyActions = {
  next(): void;
  previous(): void;
  first(): void;
  last(): void;
  fullscreen(): void;
  // A typed slide number, then Enter.
  jump(n: number): void;
  // ?: the list of keys.
  help(): void;
  // The owner's own player only: P opens the presenter view.
  presenterView?(): void;
  // The owner's live player only: black the room out, or bring it back. Left out, B and . do nothing.
  black?(): void;
  // A deck with a timer, in the owner's player or one following the talk: C starts or pauses the countdown.
  countdown?(): void;
  // A deck with a wheel, in the owner's player or one following the talk: W spins it.
  wheel?(): void;
};

// Keys belong to whatever the person is typing in: form fields, editable text
// and anything that says it is a text box.
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]',
    ) !== null
  );
}

// Space presses a focused button (Previous, Fullscreen, Copy link), so the
// player leaves it alone there.
function isButton(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, summary, [role="button"]') !== null;
}

// The player's keyboard: ←/→, Space and Shift+Space, PageUp and PageDown,
// Home and End, a slide number then Enter, F for fullscreen, B or . for the black screen while live, P for the
// presenter view, C to start or pause the countdown, W to spin the wheel and ? for this list. It returns before preventDefault while
// the person types or composes with an IME or a dialog is open, leaves shortcuts that use a
// modifier to the browser, and ignores auto-repeats of a held key. Returns the slide number typed so far.
export function usePlayerKeys(actions: PlayerKeyActions, slide: number): string {
  const { digits, shown, write } = useTypedSlide(slide);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // keyCode 229 is the IME's own keydown in browsers that don't set isComposing on it.
      if (event.isComposing || event.keyCode === 229) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isTyping(event.target) || dialogOpen()) return;
      if (event.key === 'Shift') return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        if (!event.repeat) write(digits.current + event.key);
        return;
      }
      const typed = digits.current;
      if (typed !== '') write('');
      if (typed !== '' && (event.key === 'Enter' || event.key === 'Escape')) {
        event.preventDefault();
        if (event.key === 'Enter') actions.jump(Number(typed));
        return;
      }
      if (event.key === ' ' && isButton(event.target)) return;

      const action = actionFor(event, actions);
      if (!action) return;
      event.preventDefault();
      // A held key (or a clicker that sends auto-repeats) is still swallowed,
      // but only its first keydown moves: one press, one step or slide.
      if (event.repeat) return;
      action();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, digits, write]);
  return shown;
}

function actionFor(event: KeyboardEvent, actions: PlayerKeyActions): (() => void) | null {
  switch (event.key) {
    case 'ArrowRight':
    case 'PageDown':
      return actions.next;
    case 'ArrowLeft':
    case 'PageUp':
      return actions.previous;
    case ' ':
      return event.shiftKey ? actions.previous : actions.next;
    case 'Home':
      return actions.first;
    case 'End':
      return actions.last;
    case 'f':
    case 'F':
      return actions.fullscreen;
    case 'b':
    case 'B':
    case '.':
      return actions.black ?? null;
    case 'p':
    case 'P':
      return actions.presenterView ?? null;
    case 'c':
    case 'C':
      return actions.countdown ?? null;
    case 'w':
    case 'W':
      return actions.wheel ?? null;
    case '?':
      return actions.help;
    default:
      return null;
  }
}

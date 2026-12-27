// The question for code that is about to do something that cannot be taken back once it has started, such as signing
// out: ask first, act only on true. The screen's guard (useLeaveGuard) does the asking; with no guard, or nothing
// unsaved, the answer is true at once. After the person chooses to leave, the guard is off until the next navigation.
type Guard = { ask(): Promise<boolean>; askAgain(): void };

let current: Guard | null = null;

export function askToLeave(): Promise<boolean> {
  return current === null ? Promise.resolve(true) : current.ask();
}

// For the caller whose move failed after askToLeave answered true: the question is on again at once. Does nothing
// when it was never off.
export function askAgain(): void {
  current?.askAgain();
}

// For the guard: returns the way to take itself off again.
export function registerAsk(guard: Guard): () => void {
  current = guard;
  return () => {
    if (current === guard) current = null;
  };
}

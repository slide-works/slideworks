// The question for code that is about to do something that cannot be taken back once it has started, such as signing
// out: ask first, act only on true. The screen's guard (useLeaveGuard) does the asking; with no guard, or nothing
// unsaved, the answer is true at once.
type Ask = () => Promise<boolean>;

let current: Ask | null = null;

export function askToLeave(): Promise<boolean> {
  return current === null ? Promise.resolve(true) : current();
}

// For the guard: returns the way to take itself off again.
export function registerAsk(ask: Ask): () => void {
  current = ask;
  return () => {
    if (current === ask) current = null;
  };
}

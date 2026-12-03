// The listen messages the page sends that act on the controller (C7): the Listen and Stop taps. The guest screen pushes
// them as it routes the page's messages; the controller subscribes.
export type ListenTap = { type: 'listenTapped' } | { type: 'stopTapped' };

export type PageInbox = {
  push(tap: ListenTap): void;
  subscribe(cb: (tap: ListenTap) => void): () => void;
};

export function createPageInbox(): PageInbox {
  const listeners = new Set<(tap: ListenTap) => void>();
  return {
    push(tap) {
      for (const listener of [...listeners]) listener(tap);
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
  };
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// After a control action, focus stays on the control that was used. When that control has gone (Close gives way to
// New round), focus stays in the panel instead of dropping to the page. The same when the round ends by itself and takes
// the focused button with it: phase is what the buttons shown depend on.
export function useKeptFocus(phase: string | undefined) {
  const root = useRef<HTMLElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useLayoutEffect(() => {
    const used = restore.current;
    if (used === null) return;
    restore.current = null;
    if (used.isConnected) {
      if (document.activeElement !== used) used.focus();
      return;
    }
    const panel = root.current;
    if (panel !== null && !panel.contains(document.activeElement)) panel.focus();
  }, [tick]);

  // Whether focus was last inside the panel, to tell a button that went away from focus put elsewhere.
  const inside = useRef(false);
  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      inside.current = !!root.current?.contains(event.target as Node);
    };
    // A removed button blurs while it is still connected, so it is looked at once the removal is done.
    const onBlur = (event: FocusEvent) => {
      const target = event.target as Node;
      if (event.relatedTarget === null)
        queueMicrotask(() => {
          if (target.isConnected) inside.current = false;
        });
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
    };
  }, []);
  useEffect(() => {
    // With no round shown the panel is gone, and its flag goes with it.
    if (phase === undefined) inside.current = false;
    else if (inside.current && document.activeElement === document.body) root.current?.focus();
  }, [phase]);

  const run = async (send: () => Promise<void>, used: HTMLElement | null) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      await send();
    } finally {
      sending.current = false;
      setBusy(false);
      restore.current = used;
      setTick((n) => n + 1);
    }
  };

  return { root, busy, run };
}

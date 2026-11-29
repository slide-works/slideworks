import { useCallback, useEffect, useState } from 'react';

// How long a toast stays up.
export const TOAST_MS = 3000;

// A new object per call, so the same message twice is a new toast with a fresh timer.
type Shown = { message: string };

// One toast at a time: a new message replaces the one on screen and starts its own TOAST_MS. Render the message with
// <Toast message={...} />, and hand `toast` to whatever says something.
export function useToast() {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => setShown(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const toast = useCallback((message: string) => setShown({ message }), []);

  return { message: shown?.message ?? null, toast };
}

import { useCallback, useEffect, useState } from 'react';

// How long a toast stays up.
export const TOAST_MS = 3000;

type Shown = { message: string; n: number };

// One toast at a time: a new message replaces the one on screen and starts its own TOAST_MS. Render the message with
// <Toast message={...} />, and hand `toast` to whatever says something.
export function useToast() {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => setShown(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  // n makes the same message shown twice a new toast, with a fresh timer.
  const toast = useCallback(
    (message: string) => setShown((previous) => ({ message, n: (previous?.n ?? 0) + 1 })),
    [],
  );

  return { message: shown?.message ?? null, toast };
}

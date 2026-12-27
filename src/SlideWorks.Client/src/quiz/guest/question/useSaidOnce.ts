import { useEffect, useState } from 'react';

// What this page has read out. It outlives the card: a question shown again after a board is mounted anew.
const heard = new Set<string>();

export type Line = { key: string; words: string };

// The words a polite live region holds: each key's once, as first said, so another language doesn't repeat them. They go
// in a moment after the region is there, which a screen reader needs to hear them.
export function useSaidOnce(line: Line | null): string {
  const [said, setSaid] = useState<Line | null>(null);
  const key = line?.key;
  const words = line?.words;

  // A line that goes is forgotten, so it isn't said a second time when it comes back.
  if (said !== null && said.key !== key) setSaid(null);

  useEffect(() => {
    if (key === undefined || words === undefined || heard.has(key)) return;
    const timer = setTimeout(() => {
      heard.add(key);
      setSaid({ key, words });
    });
    return () => clearTimeout(timer);
  }, [key, words]);

  return said !== null && said.key === key ? said.words : '';
}

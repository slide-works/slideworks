import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const DEBOUNCE_MS = 300;

// The list's place as a query string: "" for the first page of everyone, else "?q=…&page=…".
export function queryOf(q: string, page: number): string {
  const params = new URLSearchParams();
  if (q !== '') params.set('q', q);
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

// The search and page live in the URL, so a reload and Back keep them. Typing reaches the URL after a pause and
// starts again at page 1. Starting a search and turning a page add a history entry; refining a search replaces it.
export function useUrlSearch() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const asked = Number(params.get('page') ?? 1);
  const page = Number.isInteger(asked) && asked > 0 && asked < 1e9 ? asked : 1;
  const [typed, setTyped] = useState(q);
  // `seen` is the URL's search at the last render, `sent` the last one this box put there.
  const [seen, setSeen] = useState(q);
  const [sent, setSent] = useState(q);

  // Back, Forward or a link changed the URL under the box: show what it says.
  if (q !== seen) {
    setSeen(q);
    if (q !== sent) {
      setTyped(q);
      setSent(q);
    }
  }

  const search = useCallback(
    (next: string) => {
      setSent(next);
      setParams(queryOf(next, 1), { replace: q !== '' });
    },
    [q, setParams],
  );

  useEffect(() => {
    if (typed.trim() === q) return;
    const timer = setTimeout(() => search(typed.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed, q, search]);

  const clear = () => {
    setTyped('');
    search('');
  };
  const turnTo = useCallback((next: number) => setParams(queryOf(q, next)), [q, setParams]);
  // The URL says something the server read differently (a page past the end, a junk value): correct it in place.
  const correct = useCallback(
    (shownPage: number) => {
      const wanted = queryOf(q, shownPage);
      const written = params.toString();
      if (wanted !== (written === '' ? '' : `?${written}`)) setParams(wanted, { replace: true });
    },
    [q, params, setParams],
  );

  return { q, page, typed, type: setTyped, clear, turnTo, correct };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../../api/client';
import type { DeckCorrectionsView, PutDeckCorrectionsRequest } from '../../../api/types';

// One row being edited. `key` keeps the row's inputs apart when rows are removed.
export type CorrectionRow = { key: number; heard: string; meant: string };

type Loaded = { suggestions: string[]; max: number };
export type CorrectionsLoad =
  { kind: 'loading' } | { kind: 'failed' } | ({ kind: 'ready' } & Loaded);

export const SAVE_FAILED = "The corrections weren't saved. Try again.";

const compare = (text: string) => text.trim().toLowerCase();

// The text a person sees for a refused save, by the refusal's `error`. `rows` is the list that was sent, to name the
// repeated heard text of duplicate_heard.
export function saveMessage(error: unknown, rows: readonly CorrectionRow[]): string {
  const code = error instanceof ApiError ? error.code : undefined;
  switch (code) {
    case 'too_many_corrections':
      return 'A deck can have up to 100 corrections.';
    case 'correction_empty':
      return 'Fill in both what was heard and what was meant.';
    case 'correction_too_long':
      return 'Keep each side to 80 characters.';
    case 'duplicate_heard': {
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(compare(row.heard))) return `“${row.heard}” is already in the list.`;
        seen.add(compare(row.heard));
      }
      return SAVE_FAILED;
    }
    default:
      return SAVE_FAILED;
  }
}

// The deck's corrections list: read once from GET /api/decks/{id}/corrections, edited as rows, and sent whole by save
// with PUT. Any edit clears "Saved"; a refused save keeps the rows and sets `message`.
export function useSubtitleCorrections(deckId: string) {
  const [load, setLoad] = useState<{ id: string; state: CorrectionsLoad } | null>(null);
  const [rows, setRows] = useState<CorrectionRow[]>([]);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const nextKey = useRef(1);
  const newRow = useCallback(
    (heard: string, meant: string): CorrectionRow => ({ key: nextKey.current++, heard, meant }),
    [],
  );

  // Shows a view from the server: its rows in order, the suggestions still unused and the maximum.
  const show = useCallback(
    (view: DeckCorrectionsView) => {
      setRows(view.corrections.map((c) => newRow(c.heard, c.meant)));
      setLoad({
        id: deckId,
        state: { kind: 'ready', suggestions: view.suggestions, max: view.max },
      });
    },
    [deckId, newRow],
  );

  useEffect(() => {
    let current = true;
    const path = `/api/decks/${encodeURIComponent(deckId)}/corrections`;
    api.get<DeckCorrectionsView>(path).then(
      (view) => {
        if (current) show(view);
      },
      () => {
        if (current) setLoad({ id: deckId, state: { kind: 'failed' } });
      },
    );
    return () => {
      current = false;
    };
  }, [deckId, show]);

  const state: CorrectionsLoad = load?.id === deckId ? load.state : { kind: 'loading' };

  const edit = (change: (rows: CorrectionRow[]) => CorrectionRow[]) => {
    setSaved(false);
    setMessage(null);
    setRows(change);
  };

  // Adds a row and returns its key, so the card can focus its heard input.
  const add = (meant = ''): number => {
    const row = newRow('', meant);
    edit((current) => [...current, row]);
    return row.key;
  };

  const change = (key: number, field: 'heard' | 'meant', value: string) =>
    edit((current) => current.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  const remove = (key: number) => edit((current) => current.filter((r) => r.key !== key));

  // Resolves true when the list was saved.
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setSaved(false);
    setMessage(null);
    const body: PutDeckCorrectionsRequest = {
      corrections: rows.map(({ heard, meant }) => ({ heard, meant })),
    };
    try {
      // The answer is the saved view: trimmed text, and the suggestions the list no longer needs.
      show(
        await api.put<DeckCorrectionsView>(
          `/api/decks/${encodeURIComponent(deckId)}/corrections`,
          body,
        ),
      );
      setSaved(true);
      return true;
    } catch (error) {
      setMessage(saveMessage(error, rows));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { state, rows, saved, saving, message, add, change, remove, save };
}

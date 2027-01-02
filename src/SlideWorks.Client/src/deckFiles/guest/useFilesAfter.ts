// The list of a guest's files outside the talk (SW-569 C11): on the Thanks for joining page, and in the lobby, where a
// guest who was there finds them again.
import { useEffect, useState } from 'react';
import type { AudienceState } from '../../guest/audienceEvents';
import { useAppLanguage } from '../../i18n/AppLanguage';
import { getGuestFiles } from '../api';
import type { GuestFilesView } from '../types';

export type FilesAfter = {
  // The last answer, or null before the first one and while there is nothing to ask for.
  result: GuestFilesView | 'failed' | null;
  // A read is out over a failed one.
  retrying: boolean;
  retry: () => void;
};

type Held = { code: string; key: string; attempt: number; result: GuestFilesView | 'failed' };

// Reads once per code, phase and page language, and again on retry. An answer to an earlier read is dropped. The last
// answer stays up while the next is out, so a page already showing its files doesn't blink; a talk going live or another
// code forgets it.
export function useFilesAfter(
  code: string,
  phase: AudienceState['phase'],
  wanted: boolean,
): FilesAfter {
  const language = useAppLanguage().language.toLowerCase();
  const key = `${code}/${phase}/${language}`;
  const [held, setHeld] = useState<Held | null>(null);
  const [attempt, setAttempt] = useState(0);
  if (held && (phase === 'live' || held.code !== code)) setHeld(null);

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const answer = (result: Held['result']) => {
      if (current) setHeld({ code, key, attempt, result });
    };
    void getGuestFiles(code, language).then(answer, () => answer('failed'));
    return () => {
      current = false;
    };
  }, [wanted, code, language, key, attempt]);

  const pending = held !== null && (held.key !== key || held.attempt !== attempt);
  return {
    result: wanted ? (held?.result ?? null) : null,
    retrying: pending && held.result === 'failed',
    retry: () => {
      if (!pending) setAttempt(attempt + 1);
    },
  };
}

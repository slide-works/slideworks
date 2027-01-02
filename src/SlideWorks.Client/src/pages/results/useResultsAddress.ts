import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TalkList } from './types';

// The talk and the comparison of `?talk=&compare=` (SW-12 K9). `list` is null until it is read. An address with no
// talk, or with one that isn't listed, gives the newest and is left alone. What an address gave first, it keeps giving
// when the list is read again.
export function useResultsAddress(list: TalkList | null) {
  const [params, setParams] = useSearchParams();
  // The talk each address has given, by its `talk` ('' for none).
  const [given, setGiven] = useState<Record<string, string>>({});
  const talks = list?.talks ?? [];
  const listed = (id: string | null) => talks.find((talk) => talk.id === id);

  const asked = params.get('talk') ?? '';
  const kept = listed(given[asked] ?? null);
  const talk = (kept ?? listed(asked) ?? talks[0])?.id ?? null;
  if (talk !== null && given[asked] !== talk) setGiven({ ...given, [asked]: talk });

  const other = listed(params.get('compare'));
  const compare = other && !other.live && other.id !== talk ? other.id : null;

  const pickTalk = useCallback(
    (id: string) => {
      // What this address gave before, such as the newest while the id wasn't listed, must not win over the pick.
      setGiven((before) => ({ ...before, [id]: id }));
      setParams((before) => {
        const after = new URLSearchParams(before);
        after.set('talk', id);
        after.delete('compare');
        return after;
      });
    },
    [setParams],
  );
  const pickCompare = useCallback(
    (id: string | null) =>
      setParams((before) => {
        const after = new URLSearchParams(before);
        if (id === null) after.delete('compare');
        else after.set('compare', id);
        return after;
      }),
    [setParams],
  );

  return { talk, compare, pickTalk, pickCompare };
}

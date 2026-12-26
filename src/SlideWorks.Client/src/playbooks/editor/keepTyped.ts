import type { PlaybookInput } from '../types';
import { writeParts, type DraftPart } from './parts/partsModel';

export type Draft = {
  name: string;
  shortName: string;
  purpose: string;
  template: string | null;
  // The own text, which is a part of `parts` (or set aside while that part is removed).
  prompt: string;
  parts: DraftPart[];
  inputs: PlaybookInput[];
};

const sortFields = (_: string, value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
    : value;

// JSON with every object's fields in one order, to compare two drafts. The order of a list still counts.
export const signature = (value: unknown) => JSON.stringify(value, sortFields);

const same = (a: unknown, b: unknown) => signature(a) === signature(b);

// The rows keep their keys, so a box being typed in isn't replaced under the cursor.
const withKeys = (saved: DraftPart[], typed: DraftPart[]) =>
  saved.map((part, index) => {
    const old = typed[index];
    return old && same(writeParts([old]), writeParts([part])) ? { ...part, key: old.key } : part;
  });

// The fields after a save: what the server saved, except the ones changed since `sent` went, which stay as typed.
export function keepChanged<T extends object>(saved: T, typed: T, sent: T): T {
  const kept = { ...saved };
  for (const key of Object.keys(sent) as (keyof T)[]) {
    if (!same(typed[key], sent[key])) kept[key] = typed[key];
  }
  return kept;
}

// The playbook draft after a save. Parts carry keys of their own, so they are compared as they would be sent.
export function keepTyped(saved: Draft, typed: Draft, sent: Draft): Draft {
  return {
    ...keepChanged(saved, typed, sent),
    parts: same(writeParts(typed.parts), writeParts(sent.parts))
      ? withKeys(saved.parts, typed.parts)
      : typed.parts,
  };
}

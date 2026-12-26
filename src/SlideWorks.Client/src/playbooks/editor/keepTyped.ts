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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The rows keep their keys, so a box being typed in isn't replaced under the cursor.
const withKeys = (saved: DraftPart[], typed: DraftPart[]) =>
  saved.map((part, index) => {
    const old = typed[index];
    return old && same(writeParts([old]), writeParts([part])) ? { ...part, key: old.key } : part;
  });

// The draft after a save: what the server saved, except the fields changed since `sent` went, which stay as typed.
export function keepTyped(saved: Draft, typed: Draft, sent: Draft): Draft {
  const pick = <K extends keyof Draft>(key: K): Draft[K] =>
    same(typed[key], sent[key]) ? saved[key] : typed[key];
  return {
    name: pick('name'),
    shortName: pick('shortName'),
    purpose: pick('purpose'),
    template: pick('template'),
    prompt: pick('prompt'),
    inputs: pick('inputs'),
    parts: same(writeParts(typed.parts), writeParts(sent.parts))
      ? withKeys(saved.parts, typed.parts)
      : typed.parts,
  };
}

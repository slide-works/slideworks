import type { PageWrite } from '../types';

export type PagePrefill = Pick<PageWrite, 'name' | 'shortName' | 'purpose' | 'text'>;

const FIELDS = ['name', 'shortName', 'purpose', 'text'] as const;

// What the playbook form sends when it makes a page instead (contract C5): `state.prefill`, four strings that may be
// empty. Anything else in the router's state is ignored.
export function prefillOf(state: unknown): PagePrefill | null {
  const prefill = (state as { prefill?: unknown } | null)?.prefill;
  if (typeof prefill !== 'object' || prefill === null) return null;
  const values = prefill as Record<string, unknown>;
  if (!FIELDS.every((field) => typeof values[field] === 'string')) return null;
  const { name, shortName, purpose, text } = values as PagePrefill;
  return { name, shortName, purpose, text };
}

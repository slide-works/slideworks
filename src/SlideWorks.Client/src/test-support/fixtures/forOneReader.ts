import type { SharingCounts } from '../../api/types';

type Reader = { source: string; through: string | null; shared: SharingCounts | null };

// The playbook and page samples fill both `through` and `shared`, which no real response does: the owner has no team
// to come through, nobody else is told the counts, and a team to come through makes an item shared, never just public.
// The stubs answer as for one reader.
export function forOneReader<T extends Reader>(view: T): T {
  if (view.source === 'yours') return { ...view, through: null };
  return { ...view, shared: null, through: view.source === 'public' ? null : view.through };
}

import type { ItemVisibility, SharingCounts, SharingLevel } from '../../api/types';

// A visibility in one word, for the places that show no counts.
export const VISIBILITY_LABEL: Record<ItemVisibility, string> = {
  private: 'Private',
  public: 'Public',
  named: 'Shared',
};

type ShareLabelInput = {
  level: SharingLevel | ItemVisibility;
  // Null for anyone but the owner.
  shared: SharingCounts | null;
  everyoneCanEdit?: boolean;
};

// Who can open a deck, playbook or page, in the words of its pill.
export function shareLabel({ level, shared, everyoneCanEdit = false }: ShareLabelInput): string {
  switch (level) {
    case 'private':
      return 'Private';
    case 'link':
      return 'Anyone with the link';
    case 'public':
      return everyoneCanEdit ? 'Public · everyone can edit' : 'Public';
    case 'named':
      return namedLabel(shared);
  }
}

function namedLabel(shared: SharingCounts | null): string {
  if (shared === null) return 'Shared with you';
  const { people, teams } = shared;
  const parts = [
    teams > 0 ? `${teams} ${teams === 1 ? 'team' : 'teams'}` : null,
    people > 0 ? `${people} named ${people === 1 ? 'viewer' : 'viewers'}` : null,
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'Only you' : parts.join(' and ');
}

import { shareLabel } from '../../components/sharing/shareLabel';
import type { ItemVisibility, SharingCounts } from '../../api/types';

type Shareable = {
  visibility: ItemVisibility;
  shared: SharingCounts | null;
  through: string | null;
  everyoneCanEdit?: boolean;
};

// The sharing pill of a playbook or page, worded as in the editor: the owner is told who can open it, anyone else the team
// it reaches them through, or how it is open to them.
export function sharingText(item: Shareable, own: boolean): string {
  if (!own && item.through !== null) return `Through ${item.through}`;
  return shareLabel({
    level: item.visibility,
    shared: item.shared,
    everyoneCanEdit: own && item.everyoneCanEdit,
  });
}

export const accessText = (canEdit: boolean) => (canEdit ? 'Can edit' : 'Can view');

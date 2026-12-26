import type { ItemVisibility } from '../../api/types';
import { accessText } from './sharingText';
import { VisibilityPill } from './VisibilityPill';

// A list row's Sharing cell. `canEdit` is null on the person's own, which needs no "Can edit".
export function SharingPills({
  visibility,
  label,
  canEdit,
  labelTestId,
  accessTestId,
}: {
  visibility: ItemVisibility;
  label: string;
  canEdit: boolean | null;
  labelTestId: string;
  accessTestId: string;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <VisibilityPill visibility={visibility} label={label} testId={labelTestId} />
      {canEdit !== null && (
        <span data-testid={accessTestId} className="pill pill-neutral">
          {accessText(canEdit)}
        </span>
      )}
    </span>
  );
}

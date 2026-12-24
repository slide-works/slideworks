import { accessText } from './sharingText';

const PILL =
  'inline-flex rounded-full bg-panel-2 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-muted';

// A list row's Sharing cell. `canEdit` is null on the person's own, which needs no "Can edit".
export function SharingPills({
  label,
  canEdit,
  labelTestId,
  accessTestId,
}: {
  label: string;
  canEdit: boolean | null;
  labelTestId: string;
  accessTestId: string;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span data-testid={labelTestId} className={PILL}>
        {label}
      </span>
      {canEdit !== null && (
        <span data-testid={accessTestId} className={PILL}>
          {accessText(canEdit)}
        </span>
      )}
    </span>
  );
}

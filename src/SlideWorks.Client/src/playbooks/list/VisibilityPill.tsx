import type { ItemVisibility } from '../../api/types';

// Who can open a playbook or page: a lock, two people or a globe beside the words, green when public.
const ICONS: Record<ItemVisibility, string> = {
  private: 'M4 7V5a4 4 0 0 1 8 0v2m-9 0h10v7H3z',
  named:
    'M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm-4.5 7c0-3 2-4.5 4.5-4.5s4.5 1.5 4.5 4.5m-.5-12a2.5 2.5 0 0 1 0 5m2 2.8c1.6.7 2.5 2.1 2.5 4.2',
  public:
    'M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM1.5 8h13M8 1.5c-4 4-4 9 0 13 4-4 4-9 0-13z',
};

export function VisibilityPill({
  visibility,
  label,
  testId,
}: {
  visibility: ItemVisibility;
  label: string;
  testId: string;
}) {
  return (
    <span
      data-testid={testId}
      data-visibility={visibility}
      className={`pill items-center gap-1 ${visibility === 'public' ? 'pill-ok' : 'pill-neutral'}`}
    >
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="size-3 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d={ICONS[visibility]} />
      </svg>
      {label}
    </span>
  );
}

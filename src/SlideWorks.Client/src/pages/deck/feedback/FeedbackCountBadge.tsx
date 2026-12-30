// The count of a slide's open (not resolved, not rejected) feedback threads (SW-2070 D12), drawn on its thumbnail's
// bottom corner: amber while any of them needs the author's approval, blue otherwise. Nothing when there are none.
export function FeedbackCountBadge({
  slide,
  count,
  waiting = 0,
}: {
  slide: number;
  count: number;
  waiting?: number;
}) {
  if (count === 0) return null;
  const open = `${count} open ${count === 1 ? 'comment' : 'comments'}`;
  const label =
    waiting === 0 ? open : `${open}, ${waiting} ${waiting === 1 ? 'needs' : 'need'} your approval`;
  return (
    <span
      data-testid="feedback-count-badge"
      role="img"
      aria-label={`Slide ${slide}: ${label}`}
      title={label}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
        waiting > 0
          ? 'border-warn/50 bg-warn-soft text-warn'
          : 'border-accent/40 bg-panel text-accent-dark'
      }`}
    >
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="h-3 w-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 3h12v7.5H6.5L3 14V10.5H2V3Z" />
      </svg>
      {count}
    </span>
  );
}

import type { SlideFinding } from '../../api/types';
import { SLIDE_CHECKS_TEST_IDS } from './slideChecksTestIds';

// The count of a slide's errors and warnings (notes aren't counted), drawn on its thumbnail. Nothing when there are none.
export function SlideChecksBadge({ slide, findings }: { slide: number; findings: SlideFinding[] }) {
  const problems = findings.filter((finding) => finding.severity !== 'note');
  if (problems.length === 0) return null;
  const hasError = problems.some((finding) => finding.severity === 'error');
  const count = `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`;
  return (
    <span
      data-testid={SLIDE_CHECKS_TEST_IDS.badge}
      role="img"
      aria-label={`Slide ${slide}: ${count}`}
      title={count}
      className={`inline-flex items-center gap-1 rounded-full px-1.5 text-xs font-semibold ${
        hasError ? 'bg-bad text-panel' : 'bg-warn-soft text-ink'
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
        <path d="M8 2 1.5 13.5h13L8 2ZM8 6.5v3M8 11.6v.1" />
      </svg>
      {problems.length}
    </span>
  );
}

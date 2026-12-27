import { useState } from 'react';
import type { SlideFinding } from '../../api/types';
import { SLIDE_CHECKS_TEST_IDS } from './slideChecksTestIds';

// Up to this many findings are all shown; with more, only this many notes until the rest are asked for.
const ALL_UP_TO = 3;
const FOLDED_NOTES = 2;

// The selected slide's findings, one row each, as text. Notes sit last (the list arrives sorted). Errors and warnings
// always show; a long list of notes is folded, and another slide starts folded.
export function SlideChecksList({
  slide,
  findings,
  unchecked = false,
}: {
  slide: number;
  findings: SlideFinding[];
  unchecked?: boolean;
}) {
  const [fold, setFold] = useState({ slide, open: false });
  if (fold.slide !== slide) setFold({ slide, open: false });
  const open = fold.slide === slide && fold.open;
  const folded = foldedFindings(findings);
  const shown = open ? findings : folded;
  return (
    <div data-testid={SLIDE_CHECKS_TEST_IDS.list} className="grid gap-1.5">
      <h4 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Checks</h4>
      {unchecked && (
        <p data-testid={SLIDE_CHECKS_TEST_IDS.unchecked} className="text-meta text-bad">
          Could not check slide {slide}.
        </p>
      )}
      {findings.length === 0 && !unchecked ? (
        <p data-testid={SLIDE_CHECKS_TEST_IDS.none} className="text-meta text-ink-faint">
          No problems found on this slide.
        </p>
      ) : findings.length === 0 ? null : (
        <ul className="grid gap-1.5 text-meta text-ink">
          {shown.map((finding, index) => (
            <li key={index} data-testid={SLIDE_CHECKS_TEST_IDS.row}>
              <span className={`font-semibold ${finding.severity === 'error' ? 'text-bad' : ''}`}>
                {finding.severity}
              </span>
              {': '}
              {finding.message} <span className="font-mono text-ink-muted">({finding.where})</span>
            </li>
          ))}
        </ul>
      )}
      {folded.length < findings.length && (
        <button
          type="button"
          aria-expanded={open}
          className="btn-ghost justify-self-start"
          onClick={() => setFold({ slide, open: !open })}
        >
          {open ? 'Show fewer' : `Show all ${findings.length} checks`}
        </button>
      )}
    </div>
  );
}

function foldedFindings(findings: SlideFinding[]): SlideFinding[] {
  if (findings.length <= ALL_UP_TO) return findings;
  const notes = findings.filter((finding) => finding.severity === 'note').slice(0, FOLDED_NOTES);
  return [...findings.filter((finding) => finding.severity !== 'note'), ...notes];
}

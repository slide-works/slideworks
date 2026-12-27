import type { PageScope } from '../types';

const SCOPES: { scope: PageScope; label: string }[] = [
  { scope: 'all', label: 'All' },
  { scope: 'yours', label: 'Yours' },
  { scope: 'public', label: 'Public' },
];

// The All / Yours / Public filter of the pages list and the page picker.
export function ScopeChips({
  scope,
  testId,
  onChange,
}: {
  scope: PageScope;
  testId(scope: PageScope): string;
  onChange(scope: PageScope): void;
}) {
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
      {SCOPES.map((chip) => (
        <button
          key={chip.scope}
          type="button"
          data-testid={testId(chip.scope)}
          aria-pressed={scope === chip.scope}
          className="min-h-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 cursor-pointer rounded-full border border-edge-strong px-3 py-1 text-meta font-medium text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-dark"
          onClick={() => onChange(chip.scope)}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

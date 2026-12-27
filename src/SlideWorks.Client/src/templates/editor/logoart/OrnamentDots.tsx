// The palette tokens a slide draws an ornament dot in, and the only names the server accepts.
export const DOT_TOKENS = [
  'accent',
  'accent-2',
  'accent-glow',
  'good',
  'warn',
  'bad',
  'extra-1',
  'extra-2',
  'extra-3',
  'extra-4',
] as const;

type Props = {
  id: string;
  dots: string[];
  // The colour each token draws in; a token the palette does not hold has none.
  colours: Partial<Record<string, string>>;
  error: string | null;
  onToggle(token: string): void;
};

// The ornament dots: the ten drawable colours as toggles; the dots are drawn in the order picked.
export function OrnamentDots({ id, dots, colours, error, onToggle }: Props) {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-meta font-semibold text-ink-muted">Ornament dots</legend>
      <div className="flex flex-wrap gap-2">
        {DOT_TOKENS.map((token) => (
          <button
            key={token}
            id={`${id}-dot-${token}`}
            type="button"
            aria-pressed={dots.includes(token)}
            aria-describedby={error === null ? undefined : `${id}-dots-error`}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-meta ${
              dots.includes(token)
                ? 'border-accent bg-accent-soft text-ink'
                : 'border-edge text-ink-muted'
            }`}
            onClick={() => onToggle(token)}
          >
            <span
              aria-hidden="true"
              data-testid="ornament-swatch"
              className="size-3 shrink-0 rounded-full border border-edge-strong"
              style={{ backgroundColor: colours[token] }}
            />
            {token}
          </button>
        ))}
      </div>
      <p className="text-meta text-ink-muted">
        Up to six.{' '}
        {dots.length === 0
          ? 'None picked: the title slide shows its three usual dots.'
          : `Drawn in this order: ${dots.join(', ')}.`}
      </p>
      {error === null ? null : (
        <p id={`${id}-dots-error`} className="text-meta text-bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}

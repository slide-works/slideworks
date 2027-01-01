import { useId, type ReactNode } from 'react';

const LABEL = 'font-medium text-ink';

// A label, its control and its hint. The hint is tied to the control as its description.
export function Field({
  label,
  hint,
  hintTestId,
  className = '',
  children,
}: {
  label: string;
  hint?: ReactNode;
  hintTestId?: string;
  className?: string;
  children(control: { id: string; 'aria-describedby': string | undefined }): ReactNode;
}) {
  const id = useId();
  const hintId = useId();
  return (
    <div className={`grid min-w-0 content-start gap-1 text-meta ${className}`}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children({ id, 'aria-describedby': hint === undefined ? undefined : hintId })}
      {hint !== undefined && (
        <p id={hintId} data-testid={hintTestId} className="text-xs wrap-anywhere text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

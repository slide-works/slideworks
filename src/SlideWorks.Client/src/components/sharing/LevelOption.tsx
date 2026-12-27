import { useId, type ReactNode } from 'react';

type LevelOptionProps<Level extends string> = {
  level: Level;
  title: string;
  hint: string;
  checked: boolean;
  autoFocus: boolean;
  onPick(level: NoInfer<Level>): void;
  children?: ReactNode;
};

// One sharing level as a card with its radio. The checked card is outlined in
// the accent colour; its children, if any, show under it.
export function LevelOption<Level extends string>({
  level,
  title,
  hint,
  checked,
  autoFocus,
  onPick,
  children,
}: LevelOptionProps<Level>) {
  const hintId = useId();
  return (
    <div
      data-testid={`sharing-level-${level}`}
      className={`@container grid grid-cols-[18px_minmax(0,1fr)] gap-x-2.5 rounded-lg border px-3 py-2.5 ${checked ? 'border-accent bg-accent-soft/50' : 'border-edge'}`}
    >
      <input
        type="radio"
        data-testid="sharing-radio"
        name="sharing-level"
        value={level}
        aria-labelledby={`${hintId}-title`}
        aria-describedby={hintId}
        checked={checked}
        autoFocus={autoFocus}
        onChange={() => onPick(level)}
        className="mt-0.5 size-4 accent-accent"
        id={`${hintId}-radio`}
      />
      <div className="min-w-0 wrap-anywhere">
        <label htmlFor={`${hintId}-radio`} className="block cursor-pointer text-sm">
          <b id={`${hintId}-title`} className="block font-semibold text-ink">
            {title}
          </b>
          <span id={hintId} className="text-meta text-ink-muted">
            {hint}
          </span>
        </label>
      </div>
      {/* Beside the radio, under the words; across the whole card when large text leaves too little width there. */}
      {checked && children && (
        <div className="col-start-2 min-w-0 wrap-anywhere @max-[13rem]:col-span-2 @max-[13rem]:col-start-1">
          {children}
        </div>
      )}
    </div>
  );
}

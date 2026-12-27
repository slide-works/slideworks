import type { ReactNode } from 'react';
import { PLAYBOOKS_TEST_IDS } from '../../testIds';
import { PARTS_TEST_IDS } from './testIds';

export type OwnTextPartProps = {
  index: number;
  last: boolean;
  text: string;
  readOnly: boolean;
  error: ReactNode;
  invalid: boolean;
  describedBy?: string;
  onText(text: string): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
};

// The playbook's own text as a part: a textarea that keeps the editor's prompt test id, with the same move and remove
// buttons as a page row.
export function OwnTextPart({
  index,
  last,
  text,
  readOnly,
  error,
  invalid,
  describedBy,
  onText,
  onMove,
  onRemove,
}: OwnTextPartProps) {
  return (
    <li
      data-testid={PARTS_TEST_IDS.part}
      className="panel grid grid-cols-1 gap-2 border-accent/50 bg-accent-soft p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-5 shrink-0 text-meta text-ink-muted tabular-nums">{index + 1}</span>
        <b data-testid={PARTS_TEST_IDS.partName} className="text-ink">
          This playbook&apos;s own text
        </b>
        {!readOnly && (
          <span className="ml-auto flex flex-wrap justify-end gap-1">
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveUp}
              className="btn-ghost"
              aria-label="Move own text up"
              disabled={index === 0}
              onClick={() => onMove(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveDown}
              className="btn-ghost"
              aria-label="Move own text down"
              disabled={last}
              onClick={() => onMove(1)}
            >
              ↓
            </button>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.remove}
              className="btn-ghost"
              aria-label="Remove own text"
              onClick={onRemove}
            >
              Remove
            </button>
          </span>
        )}
      </div>
      <span className="text-meta text-ink-muted">
        The steps an agent follows. Say where each piece of data comes from, e.g. &quot;use the
        ShipLean MCP&quot;. Refer to inputs by their name.
      </span>
      {/* The box is as high as its text: a hidden copy of the text in the same cell sets the height, from 12rem to 70% of
          the screen's, and past that the box scrolls. CSS only, so the page never shrinks under the caret while it grows. */}
      <div className="grid grid-cols-1">
        <div
          aria-hidden
          data-value={`${text} `}
          className="field invisible max-h-[70svh] min-h-48 overflow-hidden font-mono wrap-break-word whitespace-pre-wrap [grid-area:1/1] after:content-[attr(data-value)]"
        />
        <textarea
          aria-label="Prompt"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          data-testid={PLAYBOOKS_TEST_IDS.prompt}
          className="field h-0 min-h-full resize-none font-mono [grid-area:1/1]"
          value={text}
          readOnly={readOnly}
          onChange={(event) => onText(event.target.value)}
        />
      </div>
      {error}
    </li>
  );
}

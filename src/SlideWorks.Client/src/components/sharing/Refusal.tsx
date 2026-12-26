import type { HTMLAttributes, ReactNode } from 'react';

// A refused change, in a red box with a mark, so it is not told by colour alone. The other props (role, test id) go on
// the words, without the mark.
export function Refusal({
  className = '',
  children,
  ...words
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div
      className={`flex gap-2.5 rounded-panel border border-bad/40 bg-bad-soft px-3 py-2 text-meta text-bad ${className}`}
    >
      <span aria-hidden className="font-bold">
        !
      </span>
      <div className="grid min-w-0 gap-0.5 wrap-anywhere" {...words}>
        {children}
      </div>
    </div>
  );
}

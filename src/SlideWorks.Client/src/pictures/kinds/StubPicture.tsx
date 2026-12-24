import type { DrawProps } from '../types';

// What a kind draws until its own task replaces it: the kind's name in a grey box.
export function StubPicture({ name, width, height }: DrawProps<unknown> & { name: string }) {
  return (
    <div
      className="flex items-center justify-center"
      style={{
        width,
        height,
        background: 'var(--sw-grid)',
        color: 'var(--sw-muted)',
        fontFamily: 'var(--sw-font-body)',
        fontSize: 48,
      }}
    >
      {name}
    </div>
  );
}

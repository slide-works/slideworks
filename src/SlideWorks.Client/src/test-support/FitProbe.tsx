import { useEffect, useRef, useState, type ReactNode } from 'react';
import { misfit } from '../pictures/fits';

// Draws the children (and a saved SVG) in a box of the given size, waits two animation frames and publishes what
// misfit says on data-result: "fits" or the sentence.
export function FitProbe({
  width,
  height,
  svg,
  children,
}: {
  width: number;
  height: number;
  svg?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<string>();
  useEffect(() => {
    const root = ref.current!;
    // A saved drawing is a document of its own; its nodes are adopted, not written as HTML.
    const saved =
      svg === undefined
        ? null
        : new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    if (saved !== null) root.append(document.importNode(saved, true));
    let live = true;
    void (async () => {
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
      if (live) setResult(misfit(root) ?? 'fits');
    })();
    return () => {
      live = false;
    };
  }, [svg]);
  return (
    <div style={{ padding: 40 }}>
      <div
        ref={ref}
        data-testid="fit-root"
        data-result={result}
        style={{
          position: 'relative',
          width,
          height,
          background: '#fff',
          fontFamily: 'sans-serif',
        }}
      >
        {children}
      </div>
    </div>
  );
}

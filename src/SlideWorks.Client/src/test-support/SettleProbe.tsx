import { useEffect, useRef, useState } from 'react';
import type { LookView } from '../api/types';
import { settlePicture } from '../pictures/settle';

// A drawing that is pending for a moment and then puts text in, as a diagram placed by a worker does, inside the real
// settlePicture. Publishes data-state: "waiting", then what it resolved with.
export function SettleProbe({ look, text }: { look: LookView; text: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<'pending' | 'done'>('pending');
  const [state, setState] = useState('waiting');
  useEffect(() => {
    const timer = setTimeout(() => setDrawing('done'), 50);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    void settlePicture(root.current!, look).then(
      (problem) => setState(problem ?? 'fits'),
      (error: Error) => setState(error.message),
    );
  }, [look]);
  return (
    <div
      ref={root}
      data-testid="settle-root"
      data-state={state}
      style={{ width: 600, height: 100 }}
    >
      <div data-drawing={drawing}>
        {drawing === 'done' && <span style={{ fontFamily: 'Inter', fontSize: 24 }}>{text}</span>}
      </div>
    </div>
  );
}

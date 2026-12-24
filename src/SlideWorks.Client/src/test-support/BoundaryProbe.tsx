import { useState } from 'react';
import { DrawingBoundary } from '../pictures/DrawingBoundary';

function Throws({ what }: { what: 'string' | 'nothing' | 'error' }): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  if (what === 'string') throw 'the diagram has no nodes';
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  if (what === 'nothing') throw undefined;
  throw new Error('the diagram has no edges');
}

// A drawing that throws a string, nothing or an Error while it renders, inside the real boundary. Publishes what the
// boundary reported on data-result.
export function BoundaryProbe({ what }: { what: 'string' | 'nothing' | 'error' }) {
  const [result, setResult] = useState('waiting');
  return (
    <div data-testid="boundary" data-result={result}>
      <DrawingBoundary onDone={setResult}>
        <Throws what={what} />
      </DrawingBoundary>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { PresenterWindowNote } from './PresenterWindowNote';

// Component tests only: the note under a router that keeps its state in the browser's history, as the app's does, so a
// page reload is a real one. It is a React root of its own, outside the test page's memory router.
export function PresenterWindowNoteHarness() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current!.appendChild(document.createElement('div'));
    createRoot(element).render(
      <HashRouter>
        <Routes>
          <Route path="/remote/:id" element={<Remote />} />
          <Route path="*" element={<Elsewhere />} />
        </Routes>
      </HashRouter>,
    );
  }, []);
  return <div ref={host} />;
}

function Remote() {
  const next = useRef<HTMLButtonElement>(null);
  return (
    <>
      <PresenterWindowNote onClosed={() => next.current?.focus()} />
      <button ref={next} type="button">
        Next
      </button>
    </>
  );
}

function Elsewhere() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <button
        type="button"
        onClick={() => navigate('/remote/deck1', { state: { presenterWindow: true } })}
      >
        From the presenter window
      </button>
      <button type="button" onClick={() => navigate('/remote/deck1')}>
        Without
      </button>
      <output data-testid="location">{location.pathname + location.search}</output>
    </>
  );
}

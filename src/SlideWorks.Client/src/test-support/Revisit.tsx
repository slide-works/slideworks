import { StrictMode, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

// Component tests only: the app under StrictMode, as main.tsx runs it, with buttons that leave the page and go back to
// the same history entry, which keeps its router state as a reload does.
export function Revisit({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <StrictMode>
      <button type="button" onClick={() => void navigate('/away')}>
        Leave page
      </button>
      <button type="button" onClick={() => void navigate(-1)}>
        Go back
      </button>
      {children}
    </StrictMode>
  );
}

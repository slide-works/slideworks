import { useNavigate } from 'react-router-dom';

// Component tests only: back and forward buttons beside the app, since a
// memory router has no browser history to drive.
export function HistoryButtons() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" data-testid="history-back" onClick={() => void navigate(-1)}>
        Back
      </button>
      <button type="button" data-testid="history-forward" onClick={() => void navigate(1)}>
        Forward
      </button>
    </>
  );
}

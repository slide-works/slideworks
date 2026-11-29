import { useNavigate } from 'react-router-dom';

// Component tests only: back and forward buttons beside the app, since a
// memory router has no browser history to drive.
export function HistoryButtons() {
  const navigate = useNavigate();
  return (
    <>
      <button data-testid="history-back" onClick={() => void navigate(-1)} />
      <button data-testid="history-forward" onClick={() => void navigate(1)} />
    </>
  );
}

import { useNavigate } from 'react-router-dom';

// Component tests only: a way in to an address from the one the app is at, as a key or a link elsewhere would be.
export function GoButton({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" data-testid="go" onClick={() => void navigate(to)}>
      Go
    </button>
  );
}

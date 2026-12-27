import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// What a new item's form hands to the saved item's: what was typed while it was being created.
export type HandedOver<T> = { typed: T; sent: T | null };

// Read once, then cleared from the history entry, which a reload and Back keep: left there, it would come back over
// what was saved since.
export function useHandedOver<T>(): HandedOver<T> | null {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const found = (state as HandedOver<T> | null)?.sent ? (state as HandedOver<T>) : null;
  const [handed] = useState(found);
  const stale = found !== null;
  useEffect(() => {
    if (stale) void navigate({ pathname, search, hash }, { replace: true });
  }, [stale, pathname, search, hash, navigate]);
  return handed;
}

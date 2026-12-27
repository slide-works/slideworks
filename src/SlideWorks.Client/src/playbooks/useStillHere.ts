import { useEffect, useRef, type RefObject } from 'react';

// False once the form is gone: a create that ends then must not move the person.
export function useStillHere(): RefObject<boolean> {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}

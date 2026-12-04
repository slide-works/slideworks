import { createContext, useContext } from 'react';

// Where the guest page's WebView sends the messages it posts (onMessage's data): routed by routeFromPage to the
// listening controller and the hub relay.
export const PageMessageContext = createContext<((data: unknown) => void) | null>(null);

export function usePageMessage(): (data: unknown) => void {
  const onMessage = useContext(PageMessageContext);
  if (!onMessage) throw new Error('usePageMessage needs the guest screen above it.');
  return onMessage;
}

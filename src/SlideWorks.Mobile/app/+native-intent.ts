import { joinHrefFor } from '../src/joinLinks';
import { links } from '../src/links';

// Maps the URLs the system hands the app to routes (contract K8, decision D16). Join links map through joinLinks.ts;
// slideworks://signed-in is swallowed,
// because on Android the sign-in redirect also arrives as an ordinary deep link, which would show Unmatched route.
const schemeSignedIn = /^slideworks:\/\/signed-in(?:[/?#].*)?$/i;

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string | null;
  initial: boolean;
}): string | null {
  if (path === null) return path;
  if (schemeSignedIn.test(path)) {
    // The browser session already delivered it; stay where the app is (Home when it is just starting).
    // null is "do nothing": expo-router 58 (build/link/linking.js, subscribe callback) only calls the listener `if (href)`.
    return initial ? String(links.home()) : null;
  }
  const join = joinHrefFor(path);
  if (join) return String(join);
  return path;
}

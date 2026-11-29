import { normaliseOrigin } from '../signIn/handoff';

// The laptop's pairing QR (L6, D39): <origin>/app/pair#code=<code>, with no deck. The origin of the URL is the server
// the phone signs in to. Pure, so it runs under Vitest.

export type PairTarget = { origin: string; code: string };

const PAIR_PATH = '/app/pair';

// null for anything that isn't a pairing URL: another app's QR, another path, a missing code, or an origin the
// sign-in rules (https, or http for local development) don't allow.
export function parsePairUrl(scanned: string): PairTarget | null {
  const text = scanned.trim();
  const hashAt = text.indexOf('#');
  if (hashAt < 0) return null;
  let url: URL;
  try {
    url = new URL(text.slice(0, hashAt));
  } catch {
    return null;
  }
  if (url.pathname.replace(/\/+$/, '') !== PAIR_PATH) return null;
  const origin = normaliseOrigin(url.origin);
  if (origin === null) return null;
  const code = new URLSearchParams(text.slice(hashAt + 1)).get('code');
  return code ? { origin, code } : null;
}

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
  const beforeHash = text.slice(0, hashAt);
  if (beforeHash.includes('?')) return null;
  let url: URL;
  try {
    url = new URL(beforeHash);
  } catch {
    return null;
  }
  if (url.username !== '' || url.password !== '' || url.search !== '') return null;
  if (url.pathname.replace(/\/+$/, '') !== PAIR_PATH) return null;
  const origin = normaliseOrigin(url.origin);
  if (origin === null) return null;
  // Exactly one fragment parameter, and it is the code.
  const params = [...new URLSearchParams(text.slice(hashAt + 1)).entries()];
  if (params.length !== 1) return null;
  const [[name, code]] = params;
  return name === 'code' && code !== '' ? { origin, code } : null;
}

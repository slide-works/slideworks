import { normaliseOrigin } from '../signIn/handoff';

// The laptop's pairing QR (L6, D39): <origin>/app/pair#code=<code>, with no deck. The origin of the URL is the server
// the phone signs in to. Pure, so it runs under Vitest.

export type PairTarget = { origin: string; code: string };

// null for anything that isn't a pairing URL: another app's QR, another path, a missing code, or an origin the
// sign-in rules (https, or http for local development) don't allow.
export function parsePairUrl(scanned: string): PairTarget | null {
  // The raw text must be exactly <scheme>://<authority>/app/pair#<fragment>: no surrounding whitespace, no userinfo
  // (even an empty one, which URL parsing drops), no query, and no path that URL parsing would normalise (trailing
  // slash, backslash, dot segments).
  const match = /^(https?):\/\/([^/?#@\\\s]+)\/app\/pair#(\S*)$/.exec(scanned);
  if (!match) return null;
  const [, scheme, authority, fragment] = match;
  let url: URL;
  try {
    url = new URL(`${scheme}://${authority}`);
  } catch {
    return null;
  }
  const origin = normaliseOrigin(url.origin);
  if (origin === null) return null;
  // Exactly one fragment parameter, and it is the code.
  const params = [...new URLSearchParams(fragment).entries()];
  if (params.length !== 1) return null;
  const [[name, code]] = params;
  return name === 'code' && code !== '' ? { origin, code } : null;
}

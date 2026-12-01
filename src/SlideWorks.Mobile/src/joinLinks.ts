import type { Href } from 'expo-router';
import { HOSTED_SERVER, links } from './links';

// The one mapping from a join link to its route (contract K8, decision D16), used by the system's deep links
// (app/+native-intent.ts) and by the QR scanner. Join links on the hosted domains open that talk on the hosted
// server; slideworks://join keeps the server it names.
const hostedJoin =
  /^https:\/\/(?:prod\.slideworks\.app|slideworks\.live)\/j\/([^/?#]+)\/?(?:[?#].*)?$/i;
const joinHostCode = /^https:\/\/slideworks\.live\/(\d{6})\/?(?:[?#].*)?$/i;
const schemeJoin = /^slideworks:\/\/join\/([^/?#]+)\/?(?:\?([^#]*))?(?:#.*)?$/i;

export function joinHrefFor(url: string): Href | null {
  const hosted = hostedJoin.exec(url) ?? joinHostCode.exec(url);
  if (hosted) return links.join(decodeURIComponent(hosted[1]), HOSTED_SERVER);
  const scheme = schemeJoin.exec(url);
  if (scheme) {
    const server = new URLSearchParams(scheme[2] ?? '').get('server') ?? undefined;
    return links.join(decodeURIComponent(scheme[1]), server);
  }
  return null;
}

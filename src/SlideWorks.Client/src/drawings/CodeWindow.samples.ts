import type { CodePanel } from './types';

// Spec-only: code in each language the specs draw.
export const SAMPLES: Record<string, CodePanel> = {
  csharp: {
    language: 'csharp',
    file: 'RateService.cs',
    text: [
      'public async Task<Rate> GetRateAsync(int id)',
      '{',
      '    var key = Key(id);',
      '    if (_cache.TryGet(key, out var r)) return r;',
      '',
      '    var quote = await _supplier.QuoteAsync(id);',
      '    _cache.Set(key, quote, TimeSpan.FromMinutes(5));',
      '    return quote;',
      '}',
    ].join('\n'),
  },
  typescript: {
    language: 'typescript',
    file: 'rates.ts',
    text: [
      'export async function getRate(id: string) {',
      '  const cached = await rates.get(id);',
      '  if (cached) return cached;',
      '',
      '  const quote = await supplier.quote({ id });',
      "  await rates.set(id, quote, { ttl: '5m' });",
      '  return quote;',
      '}',
    ].join('\n'),
  },
  sql: {
    language: 'sql',
    file: 'rates.sql',
    text: [
      'SELECT h.name, AVG(r.price) AS average_price',
      'FROM rates r',
      'JOIN hotels h ON h.id = r.hotel_id',
      "WHERE r.stay_date >= DATE '2026-12-01'",
      "  AND r.currency = 'EUR'",
      'GROUP BY h.name',
      'ORDER BY average_price DESC',
      'LIMIT 10;',
    ].join('\n'),
  },
  yaml: {
    language: 'yaml',
    file: 'deploy.yaml',
    text: [
      'service: rates',
      'replicas: 3',
      'env:',
      '  CACHE_TTL: "5m"',
      '  SUPPLIER: https://example.test/quote',
      'probes:',
      '  ready: /health/ready',
      '  live: /health/live',
    ].join('\n'),
  },
  bash: {
    language: 'bash',
    file: 'release.sh',
    text: [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      '',
      '# Build once, ship the same image everywhere',
      'docker build -t "rates:${VERSION}" .',
      'for region in eu us ap; do',
      '  kubectl -n "$region" rollout restart rates',
      'done',
    ].join('\n'),
  },
};

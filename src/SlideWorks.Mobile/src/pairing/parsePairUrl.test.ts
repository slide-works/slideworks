import { describe, expect, it } from 'vitest';
import { parsePairUrl } from './parsePairUrl';

describe('parsePairUrl', () => {
  it('reads the origin and code of a pairing url', () => {
    expect(parsePairUrl('https://slideworks.app/app/pair#code=abc123')).toEqual({
      origin: 'https://slideworks.app',
      code: 'abc123',
    });
  });

  it('allows local development over http', () => {
    expect(parsePairUrl('http://localhost:5000/app/pair#code=abc')).toEqual({
      origin: 'http://localhost:5000',
      code: 'abc',
    });
  });

  it.each([
    'https://slideworks.app/app/pair',
    'https://slideworks.app/app/pair#deck=d1',
    'https://slideworks.app/app/pair?code=abc',
    'https://slideworks.app/app/other#code=abc',
    'http://slideworks.app/app/pair#code=abc',
    'https://user@slideworks.app/app/pair#code=abc',
    'https://user:pw@slideworks.app/app/pair#code=abc',
    'https://slideworks.app/app/pair?deck=d1#code=abc',
    'https://slideworks.app/app/pair?#code=abc',
    'https://slideworks.app/app/pair#code=abc&deck=d1',
    'https://slideworks.app/app/pair#code=abc&code=def',
    'https://slideworks.app/app/pair#code=',
    'https://slideworks.app/app/pair#codex=abc',
    'https://@slideworks.app/app/pair#code=abc',
    'https://:@slideworks.app/app/pair#code=abc',
    'https://slideworks.app/app/pair/#code=abc',
    'https://slideworks.app/app//pair#code=abc',
    'https://slideworks.app/app\\pair#code=abc',
    'https://slideworks.app\\app/pair#code=abc',
    'https://slideworks.app/app/./pair#code=abc',
    'https://slideworks.app/app/x/../pair#code=abc',
    ' https://slideworks.app/app/pair#code=abc',
    'https://slideworks.app/app/pair#code=abc ',
    'https://slideworks.app/app/pair #code=abc',
    'WIFI:T:WPA;S:cafe;P:secret;;',
    'not a url #code=abc',
    '',
  ])('refuses %s', (scanned) => {
    expect(parsePairUrl(scanned)).toBeNull();
  });
});

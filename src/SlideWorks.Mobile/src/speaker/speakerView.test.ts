import { describe, expect, it } from 'vitest';
import messages from '../../../contracts/speaker-view-messages.json';
import { isSpeakerPage, originOf, parseFromPage, reloadMessage, showMessage } from './speakerView';

describe('speakerView', () => {
  it('writes the messages of speaker-view-messages.json to the page', () => {
    const { show, reload } = messages.toPage;
    expect(JSON.parse(showMessage(show.slide, show.step, show.black))).toEqual(show);
    expect(JSON.parse(reloadMessage())).toEqual(reload);
  });

  it('reads the messages of speaker-view-messages.json from the page', () => {
    for (const message of Object.values(messages.fromPage))
      expect(parseFromPage(JSON.stringify(message))).toEqual(message);
  });

  it('ignores anything else', () => {
    for (const data of [
      '',
      'nope',
      'null',
      '3',
      '{"type":"other"}',
      '{"type":"ready"}',
      '{"type":"shown","slide":"1"}',
    ])
      expect(parseFromPage(data)).toBeNull();
  });

  describe('originOf', () => {
    it.each([
      ['https://x/render/d/speaker#token=t', 'https://x'],
      ['HTTPS://Example.COM/a', 'https://example.com'],
      ['https://x:443/a', 'https://x'],
      ['http://x:80/a', 'http://x'],
      ['http://x:443/a', 'http://x:443'],
      ['https://x:8443?q=1', 'https://x:8443'],
      ['https://x.com./a', 'https://x.com'],
      ['https://[::1]:8080/a', 'https://[::1]:8080'],
    ])('normalises %s', (url, origin) => expect(originOf(url)).toBe(origin));

    it.each([
      undefined,
      '',
      'about:blank',
      'ftp://x/a',
      'javascript:alert(1)',
      '//x/a',
      'https://user:pw@x/a',
      'https://x@evil.example/a',
      'https:///a',
    ])('is null for %s', (url) => expect(originOf(url)).toBeNull());
  });

  describe('isSpeakerPage', () => {
    const minted = 'https://x/render/d/speaker?v=2#token=t1';
    it.each([minted, 'https://x/render/d/speaker?v=2', 'https://X:443/render/d/speaker?v=2#other'])(
      'accepts %s',
      (url) => expect(isSpeakerPage(url, minted)).toBe(true),
    );

    it.each([
      undefined,
      'https://x/render/d/speaker',
      'https://x/render/d/speaker?v=3',
      'https://x/render/other/speaker?v=2',
      'https://x:444/render/d/speaker?v=2',
      'http://x/render/d/speaker?v=2',
      'https://x.evil.example/render/d/speaker?v=2',
      'https://x@evil.example/render/d/speaker?v=2',
    ])('rejects %s', (url) => expect(isSpeakerPage(url, minted)).toBe(false));
  });
});

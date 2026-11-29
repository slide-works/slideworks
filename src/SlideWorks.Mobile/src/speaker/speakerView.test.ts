import { describe, expect, it } from 'vitest';
import messages from '../../../contracts/speaker-view-messages.json';
import { parseFromPage, reloadMessage, showMessage } from './speakerView';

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
});

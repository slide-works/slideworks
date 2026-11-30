import { test, expect } from '@playwright/experimental-ct-react';
import { CaptionFeedProbe } from './CaptionFeedProbe';
import { captionLine, captionsState } from './fixtures/captions';
import { guestView } from './fixtures/guestStates';
import { stubDeckHub } from './stubDeckHub';

test('a caption the stub hub pushes reaches useCaptionFeed, partial then final', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await mount(<CaptionFeedProbe code="482913" />);
  await expect.poll(() => hub.audienceJoins).toEqual(['482913']);

  hub.pushAudienceEvent(captionsState('reconnecting', { state: 'live', pausedBy: null }));
  await expect(page.getByTestId('probe-caption-state')).toHaveText('live');

  const partial = captionLine('partial', { seq: 7 });
  hub.pushAudienceEvent(partial);
  await expect(page.getByTestId('probe-caption-partial')).toHaveText(partial.text);

  // The guest is in the primary (en), and only that language's lines reach its feed.
  const final = captionLine('finalTranslated', {
    seq: 7,
    lang: 'en',
    from: 'en',
    translated: false,
  });
  hub.pushAudienceEvent(final);
  await expect(page.getByTestId('probe-caption-lines')).toHaveText(final.text);
  await expect(page.getByTestId('probe-caption-partial')).toHaveText('');
});

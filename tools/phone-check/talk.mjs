// The live deck's talk, shared by the presenting and guest scenes of one area at one size: the presenter's remote, which
// moves the slides and works the polls, and one guest's phone that joined with the code.
import { PEOPLE } from './client.mjs';
import { LIVE_LAYOUTS } from './seed.mjs';

export function talk({ app, data, base, open, upright }) {
  let started;
  let remote;
  let guest;

  async function start() {
    started ??= app.api(PEOPLE.presenter, 'POST', `/api/decks/${data.live}/live`);
    return (await started).code;
  }

  async function control() {
    await start();
    if (!remote) {
      remote = await open(PEOPLE.presenter);
      await remote.goto(`${base}/remote/${data.live}`);
      await remote
        .getByTestId('speaker-page')
        .and(remote.locator('[data-status="live"]'))
        .waitFor();
    }
    const take = remote.getByRole('button', { name: /take control/i });
    if (await take.isVisible()) await take.click();
    return remote;
  }

  return {
    start,
    remote: control,
    async guest() {
      const code = await start();
      if (!guest) {
        guest = await open(null, upright);
        await guest.goto(`${base}/j/${code}`);
        await guest.getByTestId('guest-page').waitFor();
      }
      // A scene before this one may have left the phone on its Questions tab.
      const slide = guest.getByTestId('qa-tab-slide');
      if (await slide.isVisible()) await slide.click();
      return guest;
    },
    // Moves the talk to the slide with this layout, by the slides sheet.
    async show(layout) {
      const page = await control();
      const number = LIVE_LAYOUTS.indexOf(layout) + 1;
      await page.getByRole('button', { name: 'Slides' }).click();
      await page.getByTestId(`slides-sheet-row-${number}`).click();
      await page.getByTestId('slides-sheet').waitFor({ state: 'hidden' });
      return number;
    },
    // Opens the slide's poll or question, when the slide didn't open it by itself.
    async openRound() {
      const page = await control();
      for (const testId of ['poll-strip-open', 'open-response-open']) {
        const button = page.getByTestId(testId);
        if (await button.isVisible().catch(() => false)) await button.click();
      }
    },
    async end() {
      if (started) await app.api(PEOPLE.presenter, 'DELETE', `/api/decks/${data.live}/live`);
    },
  };
}

import { CAPTIONS_TEST_IDS } from '../captions/testIds';

// The Play listing is derived from the app's package id (app.json); the App Store link is added once the app is listed.
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.slideworks.mobile';

// /app/pair, where a phone browser lands from the sign-in QR code. The code stays in the fragment, which is never sent to
// the server, so this page only points the phone at the app, which scans the code on the laptop itself.
export function AppPairPage() {
  return (
    <main
      data-testid={CAPTIONS_TEST_IDS.appPairPage}
      className="mx-auto grid max-w-sm gap-3 px-4 py-10"
    >
      <h1 className="text-lg font-semibold text-ink">Sign in with the SlideWorks app</h1>
      <p className="text-ink-muted">
        Open the SlideWorks app and tap Scan the code on your laptop.
      </p>
      <p>
        <a className="btn-ghost" href={PLAY_STORE_URL}>
          Get the app on Google Play
        </a>
      </p>
    </main>
  );
}

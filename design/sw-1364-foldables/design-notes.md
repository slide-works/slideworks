# SW-1364 SlideWorks on the foldables: iPhone Duo and Galaxy Z Fold8: design notes

Mockups: `sw-1364-mockups.html`, with section screenshots in `png/`. Every screen is drawn at the phone's real size, at 0.7 px per point (the same scale as the SW-885 mockups), on `feature/sw-885-listen` a2e4841b (PR #104). Reviewed by Joel on 2026-12-04. In round 1 he made the two-pane layout a choice on unfolded screens, then took every recommendation: Q1–Q11 became D1–D11.

## The two phones

| Screen | Size | System UI |
|---|---|---|
| iPhone Duo cover | 466 × 678 pt | Camera in the top-right corner; status column down the right edge |
| iPhone Duo inner, open | 890 × 626 pt | Status column on the right edge; camera under the screen, hidden until used |
| iPhone Duo inner, upright | 626 × 890 pt | Ordinary top status bar |
| Galaxy Z Fold8 cover | 475 × 751 dp (2.625) | Top status bar, punch hole in the middle |
| Galaxy Z Fold8 inner | 770 × 1020 dp (2.4), or 1020 × 770 sideways | Top status bar |

Confirm the point sizes and safe areas in the Xcode iPhone Duo simulator before tuning layouts.

## Why the app has to change

- **iPhone Duo inner.** A build made with the iOS 27 SDK fills most of the inner display; 27.1 fills all of it. An iOS 26 SDK build runs in a window in the middle with empty space round it. Apple says layouts must not depend on orientation or idiom, and that "fixed orientations … can break layouts". Its developer Q&A says the inner display ignores supported orientations.
- **Fold8 inner.** Android 16, for apps targeting API 36, ignores `screenOrientation`, `resizeableActivity` and aspect-ratio limits on screens at least 600 dp wide. Android 17 removes the temporary opt-out.
- Both covers stay upright as today.

## Decisions (2026-12-04)

- **D1. Guest page, unfolded, before the guest picks:** Auto. Held wide (Duo open, Fold8 sideways) it shows two panes: the slide, progress and activity card on the left; subtitles, Listen, reactions and Slide/Questions on the right, about 320 pt wide. Upright it shows PR #104's single column.
  - The rule is in `GuestFollowing`: `(orientation: landscape) and (min-width: 800px) and (min-height: 501px)`.
  - Tablets and laptops in landscape get the same two panes, with no switch.
- **D2. Sheets on unfolded screens:** a side sheet over the right pane, about 340 pt wide. This covers Listen, language, and the speaker's Setup, Subtitles and Slides. Phones keep bottom sheets.
- **D3. Speaker screen on unfolded screens:** a presenter view.
  - Wide: the slide large, with the next slide and the notes under it, and the clock, ticker, Next and actions on the right.
  - Upright: stacked, with the slide across the top, then next and notes beside the controls.
- **D4. Home, Scan, Sign-in and Speech models on unfolded screens:** a centred column, at most 440 pt wide.
  - On a short screen (the Duo open), Home's keypad sits beside the Join card.
  - Signed-in Home has two columns: Presenting now and Speech models on the left, Your talks and Shared with you on the right.
- **D5. Rotation:** on unfolded screens, every screen follows the device. Phones and cover screens stay upright, except the guest screen (SW-885 D26).
  - `app.json` gets `"orientation": "default"`.
  - The root layout locks portrait only while the screen's short side is under 600.
- **D6. iOS SDK:** pin an EAS build image whose Xcode has the iOS 27.1 SDK or later. The app's safe-area insets keep content off the Duo's status column. `supportsTablet: false` stays.
- **D7. Short screens (under 800 tall: both covers, iPhone SE):**
  - The speaker's notes become a short box with "more".
  - The next-slide preview is smaller.
  - Home's keypad keys are shorter (44 pt instead of 54).
  - The Fold8 cover needs this too, because the built Home pushes Presenting? off the bottom at 751 dp.
- **D8. Folding mid-talk:** nothing announces it. The layout changes, and the WebView's hub connection, listening, the audio session and the speaker's mic all carry on.
- **D9. Store:** take iPhone Duo screenshots for App Store Connect (they earn the Duo badge) and foldable or tablet screenshots for Play, at the device check.
- **D10. The layout switch (Joel, round 1):** two icons, "two panes" and "one column", left of the guest's language chip.
  - It shows only when the phone is unfolded.
  - Once per phone, a hint points at it.
  - The guest's pick is kept on the phone for every talk, in `localStorage`, like the Cantonese or Mandarin choice. Auto (D1) applies until the guest picks.
- **D11. The speaker gets the same switch:** Presenter view or Phone layout, in the presenter view's status row next to LIVE, kept on the phone.

## Planning notes

- One `useLayoutSize()` hook (compact, medium or wide, from `useWindowDimensions`) replaces orientation checks. Add Jest cases at 466 × 678, 890 × 626, 626 × 890, 770 × 1020 and 1020 × 770.
- Every screen uses safe-area insets on all four sides. The Duo's status column is a right inset, so the left and right insets are not equal.
- `useGuestImmersion` is unchanged: both inner sides are over 500, so they are never immersive.
- Android: confirm `targetSdkVersion` 36 in the prebuild. Don't use `PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY`.
- Guest two panes and the switch are web work in `GuestFollowing`. Add Playwright CT layouts next to `GuestFold.spec.tsx`. The switch's pick goes in `localStorage` (`sw-guest-layout`: `auto` | `two` | `one`).
- Device check (with SW-1334, SW-885's T17), on the Duo and the Fold8:
  - join on the cover, unfold, fold, turn: the slide, the line being read and the voice carry on;
  - the speaker unfolds mid-sentence: the mic and subtitles keep going;
  - take the store screenshots (D9).
- Build on `feature/sw-885-listen` until PR #104 merges, then on main.

## Sources

- [Designing for iPhone Duo (HIG)](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
- [Prepare your app for iPhone Duo](https://developer.apple.com/iphone-duo/prepare/)
- [Android 16 behaviour changes](https://developer.android.com/about/versions/16/behavior-changes-16)
- [Android 17: orientation and resizability restrictions are ignored](https://developer.android.com/about/versions/17/changes/ff-restrictions-ignored)

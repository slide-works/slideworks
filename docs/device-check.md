# Real-device check for the SlideWorks app

The Feature's acceptance check: a **release build** on a real Android phone and a real iPhone launches, joins a talk,
signs in and shows talks. Run it before a build is called good, and again for every build that changes native code
(`app.json`, `package.json`, the lockfile or a native module). A debug build (CI's `mobile-android-build` job makes one) or an emulator does not count: debug
builds do not run R8, and only a phone shows app-link verification and the system browser handoff as a person sees
them.

Record results in the table at the end (copy it into the pull request or the release notes).

## What you need

- One real Android phone and one real iPhone, with the camera app.
- A release build on each (see [Install the release build](#install-the-release-build)).
- A second device or a computer with a browser, signed in to the same SlideWorks server as the speaker.
- A deck on that server with a few slides and a **live presentation** running in the presenter window. Note the
  talk's six-digit join code and show its QR code on the big screen.
- A Google account the server approves, for the sign-in steps.
- For the app-link steps: the hosted server with `SLIDEWORKS_APPLE_APP_ID` and `SLIDEWORKS_ANDROID_CERT_SHA256` set
  (see [Phone app links](self-hosting.md#phone-app-links)).

## Install the release build

Both builds come from [docs/mobile-release.md](mobile-release.md).

- **iPhone:** run Mobile release (or build one platform, `-f platform=ios`); install the build from TestFlight once
  it has processed (5 to 30 minutes).
- **Android, the real release path:** install from Play internal testing (a tester account added in Play Console
  opens the internal test link on the phone). This is the artifact that went through R8 exactly as users get it.
- **Android, a file you can sideload:** the `app-builds` artifact holds an `.aab`, which a phone cannot install
  directly. Convert it with bundletool for the connected phone:

  ```bash
  java -jar bundletool.jar build-apks --bundle=slideworks-android-<version>-<build>.aab --output=slideworks.apks --connected-device
  java -jar bundletool.jar install-apks --apks=slideworks.apks
  ```

  The app is signed with the EAS upload key, so a sideloaded copy will not match the Play app-signing key that
  app links check; for the app-link steps use the Play internal install.

Check the build's version (on Account, reached from the Talks header, step 13) against the version the run printed in its step summary.

## The check

Do the steps in order, on **each** phone. A step passes only if the result is as written.

### A. Launch (R8 and first start)

1. Install the release build and open it. **Expected:** the splash shows, then Home with **Join a talk** and
   **Sign in**. No crash, no "keeps stopping", no blank screen. A crash here, on Android, before anything draws is the
   R8 signature below: stop and go to [R8 traps](#r8-traps-android-release-builds).
2. Force-stop the app and open it again. **Expected:** it opens to Home again, with no crash.

### B. Join a talk as a guest (no account)

3. On Home, type the talk's six-digit code and tap **Join a talk**. **Expected:** the screen shows the talk's title
   and its current slide number.
4. Move the slide in the presenter window (or from the speaker's phone remote). **Expected:** the slide number on the
   phone follows within a second or two, with no refresh.
5. Put the app in the background for 30 seconds, then return. **Expected:** it reconnects and shows the current slide
   number. Then turn on airplane mode for 10 seconds and off. **Expected:** it recovers on its own.
6. Enter a wrong code. **Expected:** a clear refusal, not a crash.

### C. Join with the phone's camera (app links)

Needs the hosted server's app-link settings. Skip and record "n/a" on a server without them.

7. **With the app installed:** point the phone's camera app at the talk's QR code, and open the link. **Expected:**
   the SlideWorks app opens straight on that talk (no browser page first), showing the title and slide number.
8. **Without the app:** on a second phone that does not have the app installed, scan the same QR code. (Do not uninstall the app from
   the first phone: the next step needs it.)
   **Expected:** the mobile web join page opens, exactly as before the app existed.
9. **Hosts the app claims.** In a messaging app or notes app, paste each link below (use the talk's real code) and
    open it. **Expected for the first three:** the SlideWorks app opens on that talk.
    - `https://prod.slideworks.app/j/<code>`
    - `https://slideworks.live/j/<code>`
    - `https://slideworks.live/<six digits>`
10. Open these three the same way. **Expected:** all open in the browser, never in the app (`prod.slideworks.app`
    claims only `/j/*`, and `slideworks.app` is the marketing site, which the app does not claim):
    - `https://prod.slideworks.app/<six digits>`
    - `https://prod.slideworks.app/decks`
    - `https://slideworks.app/j/<code>`

### D. Sign in and see talks

11. From Home tap **Sign in**. **Expected:** the server address is prefilled with the hosted server
    (`https://prod.slideworks.app`), and a server check passes.
12. Tap **Sign in with Google**. **Expected:** the system browser sheet opens on the server's confirm page: "Sign in
    to SlideWorks on {device} as {email}?". Sign in with Google if asked, then confirm and tap **Open the app**.
    **Expected:** the app comes back signed in, with no "Unmatched route" screen (on Android the redirect arrives
    twice and the app must swallow the second).
13. **Expected:** the app lands on **Talks** by itself (an approved person goes straight there). The person's decks appear, with their updated
    labels; pull down to refresh. On Talks, tap **Account** in the header and find the version: it must equal the
    run's version (`major.minor.<run number>`). Close the sheet.
14. Open a talk. **Expected:** its title and the **current slide number**, live. Move the slide in the presenter
    window; the number follows. The presenter window lists the app as a connected phone.
15. Force-stop and reopen the app. **Expected:** still signed in, and the talk list shows at once from its cache.

### E. Revoke and sign out

16. On the web, open the profile page's **Signed-in devices** panel. **Expected:** this phone is listed (the web panel
    marks no current device). Revoke it.
17. In the app, pull to refresh on Talks. **Expected:** the app returns to **Home**, signed out (an open talk screen
    loses its live updates within a second or so).
18. From Home, repeat steps 11 to 13 (sign in again; the app lands on Talks). Then on Talks tap **Account** in the
    header and tap **Sign out**. **Expected:** it asks first; after confirming, the app is on Home, signed out, and the
    web's **Signed-in devices** list no longer shows the phone.
19. Join a talk by code again. **Expected:** it works (signing out does not touch the guest identity).

### F. Appearance and permissions

20. Switch the phone to dark mode, then light mode, with the app open. **Expected:** the app follows, on Home, Join,
    Talks and Account, with readable text.
21. Open the phone's settings for the app. **Expected:** no permission is requested (Android: only network; iOS: no
    camera, microphone or location prompts appeared at any point).
22. If the build has a crash-reporting DSN: trigger nothing; check the Sentry project shows no new issue from this
    build's version. If the DSN is empty, record "no DSN".

## R8 traps (Android release builds)

R8 in full mode keeps a class named by a `-keep` rule but not its constructor, and renames fields read only over JNI.
Debug builds do not run R8, so only a release build shows these.

- **WorkManager's Room database** is created by reflection before the application starts. If anything in the app pulls
  in WorkManager, a release build crashes at launch, before crash reporting starts. The fix is the rule
  `-keep class * extends androidx.room.RoomDatabase { <init>(); }`.
- **A native library's configuration classes** (the later speech feature's sherpa-onnx) fail with `NoSuchFieldError`
  unless the library's classes are kept. That rule comes with the feature that adds the library.

Rules go in `src/SlideWorks.Mobile/app.json`, in the `expo-build-properties` plugin's `android.extraProguardRules`
(it is an empty string today).

To check for a launch crash on the phone, with USB debugging on:

```bash
adb logcat -c
adb shell monkey -p app.slideworks.mobile -c android.intent.category.LAUNCHER 1
adb logcat -d | grep -E "AndroidRuntime|FATAL|NoSuchFieldError|NoSuchMethodException|InstantiationException"
```

**Expected:** no matches. R8 is on for release builds (`app.json` sets `enableMinifyInReleaseBuilds`, decision D20).
Also confirm in the EAS build log for the Android build that a `minifyReleaseWithR8` task appears.

## Results

Record one row per device and build. Result is pass, fail (with the step) or n/a.

| Date | Device and OS | Build (version, build number) | A Launch | B Guest | C App links | D Sign in | E Revoke and sign out | F Appearance | R8 log check | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| | Android | | | | | | | | | |
| | iPhone | | | | | | | | | |

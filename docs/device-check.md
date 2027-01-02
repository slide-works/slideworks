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
21. Open the phone's settings for the app. **Expected:** only the camera (to scan the sign-in code) and the microphone (for
    live speech subtitles) are asked for, each only when first used; no location. Before step 23 no microphone prompt
    should have appeared.
22. If the build has a crash-reporting DSN: trigger nothing; check the Sentry project shows no new issue from this
    build's version. If the DSN is empty, record "no DSN".

### G. Live speech

Run on a **release** build (R8 on). On Android use the Play internal install. Needs: the speaker's phone signed in as the
deck's owner, a browser joined as a guest reading English and another reading Thai, the presenter
window open, and the deck's translations on with Thai in the list. Guests must use the web audience page in a
browser: the native app shows no subtitles to guests. How it works: [live-speech.md](live-speech.md).

Thai steps need the Thai model (Typhoon ASR 115M) active in the server's manifest. A new server seeds it; a server whose
table was seeded before it existed needs it added in the **Speech to text** tab of `/admin/translations`.

23. On the speaker's phone, open the live talk under **Presenting now** and tap **Subtitles**. Listening for starts
    with **EN** only, and the **TH** chip is disabled until its model is on the phone, so it cannot be turned on yet.
    Tap **Start subtitles**. **Expected:** with no models on the phone, nothing opens yet, and the state becomes needs
    setup. Tap **Start subtitles** a second time. **Expected:** the setup sheet opens (no microphone prompt yet). Turn
    on **TH** there. **Expected:** the sheet shows a row for each listened
    language's model and one for the voice model, each with **Get on Wi-Fi**. Downloads are not automatic: tap
    **Get on Wi-Fi** on every row and wait for all to finish and check.
24. In the setup sheet tap **Start subtitles**. **Expected:** only now the phone asks for the microphone; allow it. Speak English for 30 seconds. **Expected:** the heard words show above Next. The English guest
    sees lines appear, with partials that change. The presenter window's CC chip shows "Subtitles · EN + ไทย · {Name}'s phone" with both languages on ("Subtitles · EN · {Name}'s phone" with English only). Note whether lines are
    cut at natural pauses (the JavaScript energy detector is judged here) and whether wrong lines show up in silence.
25. Speak Thai for 30 seconds. **Expected:** Thai lines show on the Thai guest.
26. Speak a mixed talk: a sentence in English, then one in Thai, then back. **Expected:** each line lands in the
    language spoken. Record any line that lands in the wrong language (the confidence fallback is judged here).
27. Turn the **TH** chip off in Listening for, and speak Thai. **Expected:** only the English model runs. Observe
    what English-only emits: it can produce Latin-script lines from Thai speech, because nothing rejects low
    confidence. Record what you see. Turn the chip back on.
28. Turn on **Captions on the big screen**. **Expected:** the big screen shows the heard lines. Pick **ไทย** under the
    switch and speak English. **Expected:** the big screen shows Thai lines; the phone's line under the switch reads
    "On: lines in ไทย". Pick **As spoken**; English lines return. Turn the switch off; they go.
29. **Microphone.** Pair a Bluetooth mic (a headset or a wireless lav) with the phone. Open **Subtitles**. **Expected:**
    Microphone lists **Automatic**, **This phone** and the Bluetooth mic by name. Tap the Bluetooth mic and speak with
    the phone's own mic covered. **Expected:** lines keep coming, heard through the Bluetooth mic. Turn the Bluetooth mic
    off, then stop and start subtitles. **Expected:** the sheet says it isn't connected and the phone's own mic is used.
    Turn it back on, close the app and reopen the talk. **Expected:** the Bluetooth mic is still chosen.
30. Tap **Pause**. **Expected:** the guests see "{Name} paused subtitles" at once and no new lines arrive. Start again.
31. Lock the phone for 20 seconds, then unlock. **Expected:** subtitles stopped when the app left the screen; guests
    saw "Subtitles paused"; the speaker can start them again.
32. Turn on airplane mode for 45 seconds while speaking, then turn it off. **Expected:** the CC chip shows "Phone offline · catching up" and guests see "{Name}'s phone is
    reconnecting". After reconnecting, guests get only the last 30 seconds of lines, with no flood of old ones.
33. **Take control.** Sign a second phone in as someone with write access (a second collaborator, so the names differ; as the same
    person both phones show the same name), and open the same live talk. **Expected:** the new phone takes control by itself after its first join (it does not wait for a tap).
    The old phone shows "{Name} took control" with a **Take control** button, read-only. Subtitles stop on the old
    phone, and guests see "Subtitles paused" unless the new phone's models are ready and it starts them. The CC chip
    names the account in control (the new phone's person). Then tap **Take control** on the old phone to test the explicit move back: control returns at
    once and the new phone becomes read-only.
34. **The QR signs in only.** In the presenter window open **Phone**, tap **Show code**, and scan it from the app on a
    phone that is signed out. **Expected:** the app signs in and lands on Talks. It does not open the talk, and no
    deck is in the link. Scan the same code again. **Expected:** refused, because each code works once. Wait 2 minutes
    on a fresh code. **Expected:** it expires. A signed-in app has no scanner, so to rescan, sign out first or use a second
    signed-out phone.
35. On the iPhone (an EAS build), repeat steps 23 to 34. **Expected:** the
    microphone and camera prompts show with their text, and subtitles work the same.
36. Check in Settings that the app asks only for the microphone and the camera. On Android, run the
    [R8 log check](#r8-traps-android-release-builds) with subtitles started in the middle (the Speech path check there):
    no `NoSuchFieldError` from the sherpa-onnx classes.

### H. Get a file (guest)

The app can't download inside its page, so **Get** hands the file's address to the phone's own browser. Needs: a live
talk of a deck whose audience has two files from the start, a PDF and a ZIP (added under **Files** on the deck page,
for the audience, with no slide), and the phone joined to it as a guest (step 3). Hold the phone upright: a short
sideways screen hides the tabs. Step 42 needs a wait of more than 12 hours after step 41.

37. Open the **Files** tab and tap **Get** on the PDF. **Expected:** the phone's browser (Chrome, Safari) opens and
    shows or downloads the PDF. The app's page never shows the file itself.
38. Go back to SlideWorks. **Expected:** the same talk is still on screen, on the Files tab, with no offline screen and
    no reload. Open the Slide tab and move the slide in the presenter window: the phone follows.
39. Repeat steps 37 and 38 with the ZIP. **Expected:** the browser downloads it (on an iPhone, Safari asks first); it is
    in the phone's Downloads (Android) or the Files app (iPhone), and it opens.
40. Set the phone's language to Thai, join again and **Get** the PDF. **Expected:** as steps 37 and 38.
    Then set the language back.
41. End the talk. Within 2 hours, force-stop SlideWorks, then open the talk's link pasted as in step 9 (without app
    links, type the code on Home). **Expected:** the talk's page shows **Thanks for joining** with the PDF and the ZIP
    and the last day they can be downloaded. **Get** on the PDF does as in steps 37 and 38, back on the same page.
42. More than 12 hours later, on the same phone, without opening SlideWorks in between (so the app has dropped its guest
    id), open the link or type the code again. **Expected:** the same page with both files, and **Get** still downloads
    them.

## R8 traps (Android release builds)

R8 in full mode keeps a class named by a `-keep` rule but not its constructor, and renames fields read only over JNI.
Debug builds do not run R8, so only a release build shows these.

- **WorkManager's Room database** is created by reflection before the application starts. If anything in the app pulls
  in WorkManager, a release build crashes at launch, before crash reporting starts. The fix is the rule
  `-keep class * extends androidx.room.RoomDatabase { <init>(); }`.
- **A native library's configuration classes** (live speech's sherpa-onnx) fail with `NoSuchFieldError`
  unless the library's classes are kept. `app.json` keeps `com.k2fsa.sherpa.onnx.**`; step 35 checks it.

Rules go in `src/SlideWorks.Mobile/app.json`, in the `expo-build-properties` plugin's `android.extraProguardRules`.

To check for a launch crash on the phone, with USB debugging on:

```bash
adb logcat -c
adb shell monkey -p app.slideworks.mobile -c android.intent.category.LAUNCHER 1
adb logcat -d | grep -E "AndroidRuntime|FATAL|NoSuchFieldError|NoSuchMethodException|InstantiationException"
```

**Expected:** no matches. R8 is on for release builds (`app.json` sets `enableMinifyInReleaseBuilds`, decision D20).
Also confirm in the EAS build log for the Android build that a `minifyReleaseWithR8` task appears.

**Speech path.** The launch check never loads sherpa-onnx, so it cannot catch a speech `NoSuchFieldError`. After the
models are downloaded (step 23), clear the log, start subtitles in the app, speak for 30 seconds, then read the log:

```bash
adb logcat -c
# in the app: Start subtitles, then speak English (and Thai) for 30 seconds
adb logcat -d | grep -E "AndroidRuntime|FATAL|NoSuchFieldError|NoSuchMethodException|InstantiationException"
```

**Expected:** no matches.

## Foldables (SW-1364)

Run on an iPhone Duo and a Galaxy Z Fold8 (cover and inner screens), with the build from
[docs/mobile-release.md](mobile-release.md) and a live talk as above. Nobody on the team has either phone yet, so the
**Device** rows stay open until real devices are available. Meanwhile each row that can be checked without a phone has
a **Simulator or emulator** equivalent: the iOS simulator with an iPhone Duo device type, if Xcode offers one
(`xcrun simctl list devicetypes`), and an Android emulator with a foldable AVD sized like the Fold8 (cover 475 x 751 dp,
inner 770 x 1020 dp; Android Studio's foldable profile, or a custom one). Fold and unfold the emulator from its
extended controls (Virtual sensors, Posture). A simulator check does not close a Device row.

| # | Check | Expected | Simulator or emulator equivalent | iPhone Duo | Galaxy Z Fold8 |
|---|---|---|---|---|---|
| 1 | Join on the cover | Home and the guest screen fit the cover, nothing cut off | Cover-sized window, join with a code | | |
| 2 | Unfold mid-talk | Two panes held wide, one column upright, nothing announced, hub connection and listening carry on | Change posture or resize the window to the inner size | | |
| 3 | Layout switch and its one-time hint | Switch shown only unfolded, hint once, the pick kept after leaving and rejoining | Same, on the inner-sized window | | |
| 4 | Listening through fold, unfold and turning | The line being read and the voice carry on | Start Listen, then change posture and rotate | | |
| 5 | Listen and language sheets | Open as side sheets | Inner-sized window | | |
| 6 | Speaker unfolds mid-sentence | The mic keeps going, captions continue | Present from the emulator or simulator and change posture | | |
| 7 | Presenter view | Side by side wide, stacked upright, and its switch | Inner-sized window, both orientations | | |
| 8 | Home on the Duo open | The keypad sits beside the Join card; signed in, Home is in two columns | Duo-open window (about 890 x 626) | | |
| 9 | Home on the Fold8 cover | Presenting? is visible without scrolling | Cover-sized window (475 x 751 dp) | | |
| 10 | Right-edge status column | Every screen stays clear of the Duo's right-edge status column | Duo simulator, if offered; otherwise only the test insets | | |
| 11 | Safe areas and point sizes measured | The Duo's real insets and sizes, to replace the illustrative test insets in `deviceSizes.ts` | Simulator values, marked as not measured on a device | | |
| 12 | Store screenshots (D9) | iPhone Duo screenshots for App Store Connect; foldable or tablet screenshots for Play | Emulator screenshots may be used for Play; Apple's Duo badge needs a Duo or its simulator | | |

## Results

Record one row per device and build. Result is pass, fail (with the step) or n/a.

| Date | Device and OS | Build (version, build number) | A Launch | B Guest | C App links | D Sign in | E Revoke and sign out | F Appearance | G Live speech | H Get a file | R8 log check | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | Android | | | | | | | | | | | |
| | iPhone | | | | | | | | | | | |

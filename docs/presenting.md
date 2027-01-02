# Presenting

This page is for the person giving the talk: the presenter window on the laptop, the audience window on the projector, the phone remote, the keys, quick polls, the results after the talk, deep dives, the wheel, the talk length and what happens when the Wi-Fi drops.

## Starting a talk

Clicking a slide on the deck page opens it in a dialog. **Present** there starts at that slide, and the menu beside it can start at slide 1. In the player, **Back to deck** returns to the deck page with the slide you were on open; someone the deck is shared with gets **Back to decks**. Neither shows in the audience window or in fullscreen.

Only the deck's owner can present it. On the deck page, the arrow next to **Present** opens three ways in:

- **Present** (the main button) opens the deck's player as it always did.
- **Presenter view** opens the audience window in a new window (`/d/{id}/{slug}?present`) and the presenter window in this tab (`/decks/{id}/present`). Both open from the same click, so the browser's popup blocker lets them through. On a tablet it opens the presenter window only.
- **Control from your phone** shows a QR code and a link. Scan it with your phone, or open the link there.

The audience window is the normal player. It follows the talk when the viewer owns the deck, and otherwise it shows the deck as usual. A window that opens without the owner signed in can't follow the talk; sign in as the owner on that machine instead.

Only the owner's signed-in sessions can drive a talk, on the laptop or from a phone. Anyone with the link can still view the deck.

## The presenter window

- **Now** shows the current slide, **Next** the next reveal, slide or the end of the deck, and **Notes** the speaker notes. Notes are visible only to the owner.
- The **timer** starts on the first move (a slide or a reveal), not when the window opens. The **Start timer** button or the phone starts it too. It counts up. With a talk length set, it shows the time left and turns amber at 5 minutes left and red once over. The pause button pauses and resumes it, and the reset button (or T) sets it back to zero. After a reset it stays at zero until the next move.
- Notes use a font size you can change; the size is kept in this browser only.
- Clicking a slide in the **Overview** jumps there. The overview groups slides by part.

### On a tablet or an open foldable

On a touch screen that is bigger than a phone, the window is one screen that never scrolls. Long notes and an open panel scroll in their own boxes.

- The top bar has the slide number, the timer, the live status, the subtitles chip and the live code.
- The middle shows **Now**, **Next**, the notes and any open panel.
- The bottom bar has a large **Next**, with Previous, Overview, Skip deep dives, Blackout and Questions.
- **More** holds the rest, such as [Ask the room](#ask-the-room), the time of day, resetting the timer, the talk length, the live controls, hiding the notes, the phone remote and the audience window. **End** is there too, and asks before it ends the talk.

**Presenter view** opens this window only. To open an audience window too, use **More**; it opens in a new tab. If a projector mirrors the tablet, the room sees your notes too.

The screen stays awake while the talk is live, where the browser supports it.

If you open or close a foldable during a talk, one tap takes you to the presenter window or the phone remote, whichever suits the screen. Your place in the notes is kept.

On a foldable held **half open** on a table, with the fold across the screen, the window splits at the fold. **Now** and the notes fill the upper half (**Now** alone with the notes hidden). The lower half holds **Next**, an open poll or other panel, the top bar and the bottom bar, and **More** opens there. Nothing lies on the fold. This works only in browsers that report the fold; in the others the window looks as it does on a tablet.

### Keys

| Key | Does |
|---|---|
| → / PageDown / Space | Next |
| ← / PageUp | Previous |
| Home / End | First / last slide |
| A slide number, then Enter | Jump to that slide (up to 4 digits) |
| O | Overview |
| N | Notes |
| B or . | Blackout (the audience window goes black; press again to return) |
| D | Skip deep dives |
| T | Reset the timer |
| C | Start or pause the [countdown](#countdown-timers), in a deck with a timer |
| W | [Spin the wheel](#spin-the-wheel), on a wheel slide |
| Esc | Close the overview or the open dialog |
| ? | The list of keys |

The presenter window also has P, R, A and H for polls, word clouds and open answers (P also opens [Ask the room](#ask-the-room)), and ? lists every key.

### Keys in the player and the audience window

| Key | Does |
|---|---|
| → / PageDown / Space | Next |
| ← / PageUp / Shift+Space | Previous |
| Home / End | First / last slide |
| A slide number, then Enter | Jump to that slide |
| F | Fullscreen |
| B or . | Blackout, while the deck is live |
| P | Presenter view (the owner's player only) |
| C | Start or pause the countdown (the owner's player, in a deck with a timer) |
| W | Spin the wheel, on a wheel slide (the audience window while it follows the talk, and the owner's player) |
| ? | The list of keys |

No key works while you are typing in a field or a dialog is open. You can drive from the audience window's own screen if you have to. If the screen is black and no presenter window or phone is connected any more (closed, reloaded or crashed), the window says so: press B to bring the slide back. A crash is noticed after about half a minute.

## Ask the room

A quick poll asks the room something on their phones without a poll slide. Press **Ask the room** in the presenter window (in **More** on a tablet) or on the phone remote, type a question if you want one (up to 120 characters), and pick the answers:

| Key | Answers |
|---|---|
| 1 | Yes / No |
| 2 | Yes / No / Not sure |
| 3 | Agree to disagree, 5 steps |
| 4 | Rating, 1 to 5 stars |
| 5 | A / B / C / D, or your own four words of up to 60 characters |
| 6 | A number, from 0 to 100 unless you change the range |
| 7 | Word cloud: each guest sends up to three words of up to 25 characters |
| 8 | Short text: each guest answers in up to 200 characters |

The result lies over the slide on the big screen, and the slide itself doesn't change. A number stays hidden until you close the poll. The others show answers as they arrive, unless you tick **Hide results until I close it**. A word cloud and a short text always show them as they arrive, so **Hide results** is off for those two.

In the presenter window, **P** opens the menu and 1 to 8 start a poll. Esc closes the menu. While the poll is open, P closes it. While a result is showing, P does nothing.

**Ask the room** is off on a slide with its own question (a poll, a question type, a quiz, a word cloud or an open question), while the deck isn't live, and while a quick poll or its result is showing.

While the poll is open you can **Close poll**, **Reveal results** if they are hidden, or **Make it small** (**Show it big** brings it back). After you close it, the final result stays up and you can go **Back to the slide**, ask it again with **New round**, or **Save as slide**. Earlier rounds are kept.

For a word cloud or short text, the presenter window's panel and the phone remote's strip also list what the room sent. **Hide** takes an entry off the screen and **Restore** puts it back, and **H** hides the focused entry. A hidden word comes back if someone sends it again. While your pointer or finger is on the list, its order stays as it is.

Moving to another slide closes a quick poll and keeps its answers. So does ending the talk. Coming back to the slide doesn't reopen it. Revealing the slide's next step, blacking out the screen and the countdown don't count as moving. A poll that closes with no answers in any round is dropped.

### Saving a quick poll as a slide

A closed poll with answers can become a slide, placed after the slide you asked it on. It is a `poll`, `scales`, `guess`, `word-cloud` or `open-text` slide with the same texts, and it opens when you reach it. A poll you asked without a question needs one now. A save during the talk waits until the talk ends, so the new slide never turns up in front of the room. The answers stay with the talk they came from.

After the talk, the deck page has a **Quick polls from your last talk** card under Activity, for people who can present the deck. It shows the last talk's kept polls (those somebody answered) and can save them. It is absent if that talk had none. The card doesn't show older talks' polls. The [results page](#after-the-talk) does, and an agent that can edit the deck reads them with `get_results`.

## After the talk

The results page shows what the room said in one talk, one card for each question. The deck page gets a **Results** button once a talk has an answer. On a phone it comes after the talk length. The button is for people who can edit the deck (see [who can read the results](audience.md#results-of-a-talk)).

**Talk** lists the deck's talks, newest first, with how many joined each. A talk nobody answered isn't listed, and a line at the foot says how many were left out. Above the cards are the number who joined, the number of questions, the average share who answered (quizzes and Q&A aren't in it) and the length in minutes. While a talk is still running the page says so and reads the answers again every 10 seconds.

A card shows:

- Polls, scales, rankings and 100 points as bars.
- A grid as numbered dots with a list of names, a guess as the spread with the middle guess (and the real number if you showed it), and a pin as dots on the picture.
- A word cloud as words with their counts. The first 40 show, with a button for the rest.
- Typed answers five at first. **Show all** opens the list, 100 at a time.
- Q&A as the three questions with the most votes.
- A quiz as its first three places and **See who picked what**, which opens the quiz results. A quiz played more than once in a talk shows the last game that has results.

Hidden answers are left out, and the card says how many. A pill says **Slide edited since** or **Slide deleted since** when the slide has changed. A round from before SlideWorks kept each question's wording shows the slide's question as it is now.

### Rounds

A question asked in more than one round shows the newest. **Round 1**, **Round 2** and so on switch between them. While you compare talks there is no switch, and each side is the newest round.

While a poll that takes typed answers is open, an answer somebody changes moves to the end of the list.

### Comparing two talks

**Compare with** lists the other talks that have ended. Polls, scales, rankings and 100 points get a second bar for the other talk, under a legend that says which is which. Other cards say why there is none: **This talk only**, **Not asked on** the other talk's date, or **Changed between the talks** when the wording, the options or the scale differ. A quick poll belongs to its one talk, so it says **Not asked on**.

### Download CSV

**Download CSV** saves one talk after it has ended. While it runs the button is off and says **Ready when the talk ends**. The file is named after the deck and the day of the talk, and holds every round of every question, with these columns:

| Column | Holds |
|---|---|
| `slide` | The slide number. Empty for a deleted slide, and for Q&A in a deck with no Q&A slide. A quick poll keeps the number of the slide it was asked on |
| `type` | The kind of question, such as `poll` or `wordCloud` |
| `question` | Its wording. For a quiz, the wording of each quiz question |
| `round` | The round's number |
| `answer` | An option, statement, item, word, typed answer or Q&A question. For a guess, a range such as `0 to 100`, or `Middle guess`. For a pin, a spot such as `x 120, y 840` |
| `count` | Votes for an option or a Q&A question, uses of a word, 1 for a typed answer, guesses in a range or pins on a spot. For scales, rankings, points, grids and the middle guess, how many answered |
| `value` | The average for scales, rankings and points (the total in quadratic voting), a grid item's place, or the middle guess. Otherwise empty |

The file doesn't say who answered. It has no hidden answers and doesn't say how many there were. A guess's real number and a quiz's places and player names aren't in it. A cell that starts with `=`, `+`, `-` or `@` gets an apostrophe in front, so a spreadsheet doesn't run it as a formula.

An agent that can edit the deck reads the same talk with [`get_results`](self-hosting.md).

## Deep dives

A slide marked as a deep dive is skipped while **Skip deep dives** is on (D, or the toolbar button). The next-slide panel names the deep dives it skips, so you know what you're passing over. Turning skipping off brings them back in order.

## Talk length

A deck can have an optional talk length in whole minutes (1 to 600). The owner, or a person with write access, sets it from the timer in the presenter window (the length itself, or **Set length**) or from **Set talk length** on the deck page. An agent sets it with `set_talk_length`, and `PUT /api/decks/{id}/talk-length` does the same. Clearing it (`null`) removes the countdown; the timer then only counts up. Each change appears in the deck's activity.

## Countdown timers

A slide can carry a timer, such as 25 minutes for group work. An agent sets it (see [which slides take one](layouts.md#timers-on-other-slides)). The countdown is what the big screen, the presenter window, the phone remote and guests' phones then count together. It is not the talk timer: that one is private and counts the talk, and neither changes the other.

- It starts when its slide shows, or waits for **Start** if the timer is set to start by hand. It keeps running when you move on, and the big screen shows it only on its own slide. A timer slide you reach while another countdown has time left waits.
- The presenter window's panel and the phone remote's strip have **Start**, **Pause** and **Resume**, **− 1 min** and **+ 1 min**, **Reset**, and at zero **Clear**. On another timer slide they also offer to end the running one and start this one. **C** starts or pauses.
- At zero the slide says **Time’s up**, and nothing moves on by itself. Coming back to a slide whose timer has run or was cleared shows the full time, waiting for **Start**.
- **Go live** makes the timers you used in rehearsal new again, so they start by themselves when you reach them. The timer of the slide on screen is the exception, as is one still counting: a countdown with time left goes on, and its label shows on guests' phones even if the room hasn't seen its slide.
- When the deck isn't live and no presenter window or phone is driving it, the owner's player counts by itself. Going live then starts the slide on screen again at its full length.
- If the server restarts, the first window to rejoin brings the countdown back with the time it had left. Neither its slide nor the slide on screen starts again by itself.
- With the chime on, the big screen plays two soft notes at zero, on any slide and behind a blackout. Phones and the presenter window stay silent. A browser may block sound until you click or press a key in that window (in your own player, click the middle: a click near either side also moves the slide): the presenter window's panel then says **The big screen can’t play the chime yet. Click on it once.** On the phone remote the folded strip shows a small sound blocked icon, and the open strip has the same sentence. A player that is counting by itself says **Click once so the chime can play.**

## Spin the wheel

A [wheel slide](layouts.md#the-wheel-slide) picks one name or topic at random. The server makes the pick, so the big screen, your screens and guests' phones all stop on the same one. A spin takes five seconds, and none of them names the result before it ends.

### Spinning

- **Next** spins a wheel that has no result yet, and the next **Next** moves on. This works from the keys, a clicker, a swipe, the phone remote and the native app. **Next** while the wheel is still turning moves on, and the pick counts.
- **W**, **Spin** and a click on the wheel spin it too, also after it has a result (**Spin again**). The click works on the big screen and in your own player, wherever **W** works there, and there it doesn't move the slide. You can't click the wheel on the slide shown in the presenter window or on the phone remote.
- The presenter window's panel and the phone remote's strip have **Spin**, **Keep Noor in** or **Take Noor off** for the last pick (**it** for an entry of more than 20 characters), and **Put all back**. The native app has no buttons for the wheel; the [phone remote](#the-phone-remote) in a browser does. The remote's open strip also has **Who is on the wheel** (see [Who comes off](#who-comes-off)). A phone without control sees the strip's one line and no buttons.
- Going back from a spun wheel takes two presses. The first stays on the slide with the result still showing, and **Next** from there moves the step forward again without spinning. Coming back to a spun wheel shows its result.
- Two presses made before the first is answered spin once.
- While a window is reconnecting, its wheel buttons are off.

### Who comes off

- By default the entry picked comes off at the next spin, and its result stays on screen until then. A slide with `"after": "keep"` leaves it on. **Keep Noor in** or **Take Noor off** changes that for the last pick. With two names left, the next spin takes the last pick off first, so the wheel turns with one name on it and the room can see who it will be.
- The presenter window lists every entry with a tick, and **Who is on the wheel** in the phone remote's open strip opens the same list. Press a name to take it off the wheel or to put it back; the last pick has nothing to press. A phone without control doesn't have the list.
- A spin needs at least two entries on the wheel. **Put all back** returns every entry, forgets the picks and leaves the wheel unspun.

### How long picks last

Each wheel keeps its own picks until **Go live**, or until no window or phone has been connected for 2 hours. **Go live** clears every wheel, so nobody picked in a rehearsal stays picked. Picks aren't saved after the talk, and the slide shows only the last pick and, under **Before**, the four picked before it, so for a raffle, write the winners down. Without Redis, a restart or a deploy starts the wheels again: the slide comes back with the whole wheel and no result.

If someone edits a wheel's entries during the talk, your screens catch up when the room next comes to the wheel, or at the next press that changes it. Until then a screen may fade the wrong slice. Entries that were off stay off by name.

### Playing a deck on your own

In your own player, or that of a deck you can edit, while the deck isn't live, **Next**, **W** and a click spin the wheel too. The picks stay in that page: reloading it, or going live, starts the wheels again.

If a spin fails, for example because the connection dropped or no answer came within 10 seconds, the player shows a message and stays on the slide. Press **Next** again to move on, so a failed spin doesn't hold up the talk. **W** or a click tries the spin again, and so does **Next** if you leave the slide and come back.

A translated deck played in one of its other languages shows the translated entries on the slices. The result and **Before** beside the wheel show each name in the deck's main language. Guests' phones get the picked name in their own language.

In the player of someone who can't edit the deck, such as a reviewer or anyone with the link, the whole wheel stands still and **Next** goes straight past it.

## The phone remote

Open the phone remote from the Present menu's **Control from your phone** item, or go to `/remote` on the phone while signed in as the owner.

- **Pick the talk**: `/remote` lists your live talks. A talk that is live opens straight to its speaker mode when you arrive from its QR code.
- **Speaker mode** (`/remote/{id}`): the current slide, then its notes underneath, then Next and Previous. **Slides** opens a list of every slide to jump to; a tap jumps there and closes the list. Blackout and Skip deep dives are on the same screen. While the deck is live for an audience, **Join code** is there too: it turns the join bar (the QR code and the code on every slide) on and off on the room's screen, the same switch as the live chip's Join bar on the laptop.
- An open poll, open answers, questions and a quiz each fold to one line, so the notes stay on screen. Tap a line to open it.
- **Ask the room** starts a [quick poll](#ask-the-room), and its strip runs it from the phone.
- On a touch screen at least 600 px wide and held sideways, and on a phone held sideways, the notes are beside the slide.
- The phone shows a status line: **Live**, **Connecting** or **Reconnecting**. Tapping the timer starts, pauses or resumes it.
- The screen stays awake while the page is open where the phone browser supports it; otherwise it may dim.

The phone and the laptop share one state. Pressing a key or button on either one moves both windows. Every control waits for the server to confirm the change, so a button that fails shows a message and changes nothing.

## When the Wi-Fi drops

- The presenter window shows **Reconnecting · the audience window won't follow until it's back**. Until the connection is back, moves, blackout, skip and the timer do nothing there: only the server moves the talk. O, N, Esc and the Overview and Notes buttons still work.
- The audience window's own keys still move its local player while it is offline. Those moves don't skip deep dives, and they are dropped when it reconnects: the live state wins.
- When the connection returns, the presenter window and the audience window catch up to the latest state.
- The phone shows **Reconnecting** and rejoins when the page becomes visible again, for example after the screen was locked.
- If every window leaves while the server keeps running, the presentation is kept in memory for 2 hours. Reopening a window within that time resumes it where it was.
- Without Redis, if the server restarts, its memory is empty. The first window to rejoin recreates the presentation from its own last position and timer.

## Limits

- Don't deploy or roll back in the middle of a talk with a countdown or a wheel. A server from before countdowns rewrites the stored presentation without the countdown, so it disappears and timers that already ran start again. Where Redis keeps that state, a server from before wheels drops the picks the same way.
- Without Redis the presentation state lives in one server process, so run one instance. To run more, see [Running more than one instance](self-hosting.md#running-more-than-one-instance).
- Two very quick presses on two devices can collapse into one move, because each press sends the absolute position and the last one wins.
- The presenter window can't make the audience window fullscreen; press **F** in the audience window itself.

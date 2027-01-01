"""Scripted guests who join a live talk and answer whichever question is on screen, as the presenter moves.

demo-python tools/demo/guests.py --deck demo-deck.json --guests 30 --seconds 20

Needs only "url" and "code" from the deck file. Prints JOINED once everyone is in, then a line for each question.
Stops when the talk ends, after --for minutes, or when it is stopped, and exits 0.
"""
import argparse
import collections
import concurrent.futures
import hashlib
import json
import signal
import sys
import threading
import time
from dataclasses import dataclass, field

import answers
from hub import Guest, Lost, Refused
from local import is_local, not_local, one_line

TICK = 0.2
JOIN_GAP = 0.15
# After a failure the wait doubles from the first to the longest. An app that says "too many" gets the longest at once.
FIRST_WAIT, LONGEST_WAIT = 1, 30
# The slides whose answers go to their own routes. A quick question asked over another slide says which it is in "answers".
OPEN_LAYOUTS = {"word-cloud": "cloud", "open-text": "text"}
# A guest answers within this much of a time limit, so nobody is cut off.
OF_THE_LIMIT = 0.7
ANSWERED = "answered"


@dataclass
class Question:
    """A round that is open for answers. quiz is the quiz's part of the activity, and slide the number of an open slide."""
    round: str
    kind: str
    text: str
    activity: dict = field(default_factory=dict)
    slide: int = 0
    limit: float | None = None


class Room:
    """What the phones have been told: the newest state, whoever heard it first."""

    def __init__(self, state):
        self.state = state
        self.ended = state["phase"] == "ended"
        self._lock = threading.Lock()
        self._news = threading.Event()
        self._news.set()

    def hear(self, event):
        with self._lock:
            if event["type"] == "audienceEnded":
                self.ended = True
            elif event["type"] == "audienceState":
                if event["seq"] <= self.state["seq"]:
                    return
                self.state = event
                self.ended = event["phase"] == "ended"
            elif event["type"] not in ("wordCloud", "openText"):
                return
        self._news.set()

    def wait(self, seconds):
        """Whether anything came within the seconds."""
        if not self._news.wait(seconds):
            # Cleared only when it was heard: news that comes just as the wait runs out is there for the next one.
            return False
        self._news.clear()
        return True


def open_question(state, read_open):
    """The Question the room can answer now, or None. read_open(slide) reads a word cloud's or open text's round."""
    current, activity = state.get("current"), state.get("activity")
    if state["phase"] != "live" or not current:
        return None
    kind = OPEN_LAYOUTS.get(current["layout"]) or (activity or {}).get("answers")
    if kind in OPEN_LAYOUTS.values():
        view = read_open(current["index"])
        if view["phase"] != "open":
            return None
        return Question(view["round"], kind, view["question"], slide=current["index"], limit=_left(view))
    if not activity:
        return None
    quiz = activity.get("quiz")
    if (quiz or activity)["phase"] != "open":
        return None
    kind = "quiz" if quiz else activity["ask"]["type"] if activity.get("ask") else "poll"
    return Question(activity["round"], kind, activity["question"], activity, limit=quiz["limit"] if quiz else _left(activity))


def _left(view):
    clock = view.get("clock")
    return (clock["closesAt"] - clock["now"]) / 1000 if clock else None


def answer_to(question, seed, number):
    """The route and the body of this guest's answer, without the revision."""
    room = answers.room_dice(seed, question.text)
    guest = answers.guest_dice(seed, question.text, number)
    if question.kind == "cloud":
        return f"/slides/{question.slide}/words", {"words": answers.words(room, guest)}
    if question.kind == "text":
        return f"/slides/{question.slide}/answer", {"text": answers.sentence(room, question.text, number)}
    activity = question.activity
    count = len(activity["options"])
    if question.kind == "quiz":
        pick = answers.quiz_pick(room, guest, question.text, count, answers.skill(seed, number))
        return "/poll/answer", {"picks": [pick]}
    if question.kind == "poll":
        most = {"one": 1, "upTo": activity.get("max"), "any": count}[activity["pick"]]
        return "/poll/answer", {"picks": answers.picks(room, guest, count, most)}
    return "/poll/answer", {"values": answers.values(room, guest, question.text, activity["ask"], count)}


class Retry:
    """When something that failed may be tried again."""

    def __init__(self):
        self.failures = 0
        self._at = 0

    def due(self):
        return time.monotonic() >= self._at

    def failed(self, problem):
        """Returns the seconds to wait."""
        too_many = isinstance(problem, Refused) and (problem.status == 429 or problem.error == "too_many_attempts")
        wait = LONGEST_WAIT if too_many else min(FIRST_WAIT * 2 ** self.failures, LONGEST_WAIT)
        self.failures += 1
        self._at = time.monotonic() + wait
        return wait


class Crowd:
    def __init__(self, url, code, size, seconds, seed):
        # The same seed gives the same phones, so starting again in one talk brings back the same guests, not more.
        self.guests = [Guest(url, code, number, hashlib.sha256(f"{seed}|{code}|{number}".encode()).hexdigest()[:32])
                       for number in range(size)]
        self._seconds = seconds
        self._seed = seed
        self._room = None
        self._pool = concurrent.futures.ThreadPoolExecutor(max_workers=8)
        self._question = None
        self._named = False
        self._due = []
        self._lock = threading.Lock()
        # For each round, what came of each guest's answer: ANSWERED, or why there is none.
        self._outcomes = collections.defaultdict(dict)
        self.refused = 0
        self.failed = 0
        self._reading = None
        self._rejoins = {}
        self._left = threading.Event()

    def join(self):
        # One after another: the first refusal stops the rest, so a wrong code is one miss and not one for each guest.
        self._room = Room({"phase": "lobby", "seq": -1})
        for guest in self.guests:
            self._join(guest)
            time.sleep(JOIN_GAP)
        say(f"JOINED {len(self.guests)}")

    def follow(self, until):
        # On a thread of its own: a join can take half a minute when the app is slow, and the others go on answering.
        threading.Thread(target=self._keep_joined, daemon=True).start()
        while not self._room.ended and time.monotonic() < until:
            if self._room.wait(TICK) or (self._reading and self._reading.due()):
                self._look()
            self._send_due()
        say("The talk ended." if self._room.ended else "Time is up.")

    def leave(self):
        self._left.set()
        self._pool.shutdown(wait=True, cancel_futures=True)
        self._finish_question()
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(_leave, self.guests))

    def _look(self):
        state = self._room.state
        if not self._named and ((state.get("activity") or {}).get("quiz")):
            self._named = True
            self._plan(self._give_name, min(self._seconds, 6))
        try:
            question = open_question(state, self._read_open)
        except Exception as problem:
            # Nothing more may be heard while this question is open, so it is read again without waiting for news.
            self._reading = self._reading or Retry()
            self._reading.failed(problem)
            self._count(problem, "the room")
            return
        self._reading = None
        if (question and question.round) == (self._question and self._question.round):
            return
        self._finish_question()
        self._question = question
        if question:
            # A question that comes back is planned again: _answer leaves out the guests who have answered it.
            spread = min(self._seconds, question.limit * OF_THE_LIMIT) if question.limit else self._seconds
            self._plan(lambda guest: self._answer(guest, question), spread, question)

    def _read_open(self, slide):
        reader = next((guest for guest in self.guests if guest.joined), self.guests[0])
        return reader.call("GET", f"/slides/{slide}/response")

    def _plan(self, act, seconds, question=None):
        """Everyone acts once within the seconds, most of them early, in an order of its own for each question."""
        dice = answers.room_dice(self._seed, question.text if question else "names")
        now = time.monotonic()
        for guest in self.guests:
            self._due.append((now + dice.triangular(0, seconds, seconds * 0.35), guest, act, question))

    def _send_due(self):
        now = time.monotonic()
        waiting = []
        for due in self._due:
            at, guest, act, question = due
            if question and question is not self._question:
                continue
            if at > now or not guest.joined:
                waiting.append(due)
            else:
                self._pool.submit(self._attempt, act, guest, question)
        self._due = waiting

    def _attempt(self, act, guest, question):
        try:
            act(guest)
        except Exception as problem:
            # Nobody reads the pool's results, so anything not caught here would be lost without a word.
            why = self._count(problem, f"guest {guest.number}")
            if question:
                self._note(question, guest, why)

    def _count(self, problem, who):
        """Prints what went wrong, counts it, and returns the word for it."""
        if isinstance(problem, Lost):
            say(f"LOST {who}: {one_line(problem)}")
            return "lost the app"
        if isinstance(problem, Refused):
            with self._lock:
                self.refused += 1
            say(f"REFUSED {who}: {one_line(problem)}")
            return "refused"
        with self._lock:
            self.failed += 1
        say(f"FAILED {who}: {one_line(f'{type(problem).__name__}: {problem}')}")
        return "failed"

    def _note(self, question, guest, outcome):
        with self._lock:
            outcomes = self._outcomes[question.round]
            if outcomes.get(guest.number) != ANSWERED:
                outcomes[guest.number] = outcome

    def _answer(self, guest, question):
        path, body = answer_to(question, self._seed, guest.number)
        if question.slide:
            view = guest.call("GET", f"/slides/{question.slide}/response")
            now, done = view, view.get("mineWords") or view.get("mineText")
            revision = view["revision"]
        else:
            view = guest.call("GET", "/poll")
            now, done, revision = view.get("activity") or {}, view.get("mine"), 0
        if done:
            return self._note(question, guest, "had answered before")
        if now.get("round") != question.round:
            return self._note(question, guest, "saw another question")
        if now["phase"] != "open":
            return self._note(question, guest, "saw it closed")
        guest.call("PUT", path, {"round": question.round, "revision": revision, **body})
        self._note(question, guest, ANSWERED)

    def _give_name(self, guest):
        name = answers.NAMES[guest.number % len(answers.NAMES)]
        try:
            guest.call("PUT", "/quiz/name", {"name": name})
        except Refused as refused:
            if "suggestion" not in refused.body:
                raise
            # Someone has the name: take the one the app offers, as the phone page does.
            guest.call("PUT", "/quiz/name", {"name": refused.body["suggestion"]})

    def _join(self, guest):
        self._room.hear({"type": "audienceState", **guest.join(self._hear)})

    def _hear(self, event):
        try:
            self._room.hear(event)
        except Exception as problem:
            self._count(problem, "the room")

    def _keep_joined(self):
        while not self._left.wait(TICK):
            self._rejoin()

    def _rejoin(self):
        """Brings dropped guests back. Each has a wait of its own, so one that can't come back holds up nobody."""
        for guest in self.guests:
            if self._room.ended or self._left.is_set():
                return
            retry = self._rejoins.get(guest)
            if guest.joined or (retry and not retry.due()):
                continue
            try:
                self._join(guest)
                self._rejoins.pop(guest, None)
            except Exception as problem:
                if isinstance(problem, Refused) and problem.error == "no_session":
                    # The code is gone, so the talk ended while this guest was away. Trying it again would be a miss.
                    self._room.ended = True
                    return
                retry = self._rejoins.setdefault(guest, Retry())
                wait = retry.failed(problem)
                if retry.failures == 1 or not isinstance(problem, Lost):
                    self._count(problem, f"guest {guest.number}, who tries to join again in {wait} s")

    def _finish_question(self):
        if self._question:
            with self._lock:
                outcomes = dict(self._outcomes[self._question.round])
            counts = collections.Counter(
                outcomes.get(guest.number, "hadn't got to it" if guest.joined else "not connected") for guest in self.guests)
            answered = counts.pop(ANSWERED, 0)
            skipped = ", ".join(f"{count} {why}" for why, count in counts.most_common())
            say(f"{self._question.kind}: {answered} answered \"{self._question.text}\""
                + (f" ({counts.total()} skipped: {skipped})" if skipped else ""))
        self._question = None


def _leave(guest):
    try:
        guest.leave()
    except (Lost, Refused):
        # The app is gone or has already let this guest go.
        pass


def say(line):
    print(line, flush=True)


def _stop(*_):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description="Scripted guests answer a live SlideWorks talk.")
    parser.add_argument("--deck", required=True, help="the file deck.py wrote")
    parser.add_argument("--guests", type=int, default=30)
    parser.add_argument("--seconds", type=float, default=20, help="how long the answers to one question take to come in")
    parser.add_argument("--for", type=float, dest="minutes", default=float("inf"), help="stop after this many minutes")
    parser.add_argument("--seed", type=int, default=1, help="another number gives another room")
    args = parser.parse_args()
    try:
        with open(args.deck, encoding="utf-8") as deck:
            talk = json.load(deck)
        url, code = talk["url"], talk["code"]
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(one_line(f"{args.deck} isn't a deck file from deck.py: {type(error).__name__}: {error}"))
    if not is_local(url):
        sys.exit(not_local(url))
    signal.signal(signal.SIGTERM, _stop)
    until = time.monotonic() + args.minutes * 60
    crowd = Crowd(url, code, args.guests, args.seconds, args.seed)
    try:
        crowd.join()
        crowd.follow(until)
    except (Refused, Lost) as problem:
        sys.exit(one_line(f"The guests can't join: {problem}"))
    except Exception as error:
        sys.exit(one_line(f"The guests stopped: {type(error).__name__}: {error}"))
    except KeyboardInterrupt:
        say("Stopped.")
    finally:
        crowd.leave()
    say(f"{crowd.refused} requests refused.")
    if crowd.failed:
        say(f"{crowd.failed} things failed: see the FAILED lines.")


if __name__ == "__main__":
    main()

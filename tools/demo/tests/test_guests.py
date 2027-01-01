"""What the guests do when the app is away, says no or moves on. No app: the guests here answer from a script."""
import contextlib
import io
import json
import pathlib
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import guests  # noqa: E402
import hub  # noqa: E402

POLL = {"round": "r1", "phase": "open", "question": "Q", "options": ["a", "b"], "pick": "one"}


def room_state(seq=1, activity=None, layout="poll"):
    return {"type": "audienceState", "phase": "live", "seq": seq, "current": {"index": 3, "layout": layout},
            "activity": activity}


class StubGuest:
    """Joins and answers as the app would. joins and answers hold what to raise or return first, in order."""

    def __init__(self, number, joined=True, joins=(), view=None):
        self.number, self.joined = number, joined
        self.joins, self.tried = list(joins), 0
        self.view = {"activity": POLL} if view is None else view
        self.sent = []

    def join(self, hear):
        self.tried += 1
        if self.joins:
            raise self.joins.pop(0)
        self.joined = True
        return room_state()

    def call(self, method, path, body=None):
        if method == "GET":
            if isinstance(self.view, Exception):
                raise self.view
            return self.view
        self.sent.append((path, body))
        return {}

    def leave(self):
        self.joined = False


def crowd_of(*people, state=None):
    crowd = guests.Crowd("http://127.0.0.1:1", "123456", 0, 0, 1)
    crowd.guests = list(people)
    crowd._room = guests.Room(state or room_state())
    return crowd


@contextlib.contextmanager
def printed():
    with contextlib.redirect_stdout(io.StringIO()) as out:
        yield out


def refused(status, error="busy"):
    return hub.Refused("POST /hubs/deck/negotiate", status, error)


class News(unittest.TestCase):
    def test_news_that_comes_as_the_wait_runs_out_is_kept(self):
        room = guests.Room(room_state())
        room.wait(0)

        def runs_out(_):
            room.hear(room_state(2))
            return False

        with mock.patch.object(room._news, "wait", runs_out):
            self.assertFalse(room.wait(0))
        self.assertTrue(room.wait(0))
        self.assertFalse(room.wait(0))

    def test_a_round_that_could_not_be_read_is_read_again_without_news(self):
        views = [hub.Lost("away"), refused(503), {"round": "r", "phase": "open", "question": "Q", "revision": 0}]
        for first in (0, 1):
            with self.subTest(type(views[first]).__name__):
                guest = StubGuest(0, view=views[first])
                crowd = crowd_of(guest, state=room_state(layout="open-text"))
                with printed() as out, mock.patch.object(guests, "FIRST_WAIT", 0.3):
                    def comes_back():
                        guest.view = views[2]
                    threading.Timer(0.25, comes_back).start()
                    crowd.follow(time.monotonic() + 1.2)
                    crowd.leave()
                self.assertEqual([path for path, _ in guest.sent], ["/slides/3/answer"])
                self.assertIn('text: 1 answered "Q"\n', out.getvalue())

    def test_reading_again_waits_first(self):
        guest = StubGuest(0, view=hub.Lost("away"))
        crowd = crowd_of(guest, state=room_state(layout="open-text"))
        with printed() as out:
            crowd.follow(time.monotonic() + 0.7)
            crowd.leave()
        self.assertEqual(out.getvalue().count("LOST the room"), 1)


class Answering(unittest.TestCase):
    def answer(self, view):
        guest = StubGuest(0, view=view)
        crowd = crowd_of(guest)
        crowd._question = guests.open_question(room_state(activity=POLL), None)
        with printed() as out:
            crowd._attempt(lambda person: crowd._answer(person, crowd._question), guest, crowd._question)
            crowd._finish_question()
        return guest.sent, out.getvalue().splitlines(), crowd

    def test_an_open_question_is_answered_and_counted(self):
        sent, lines, _ = self.answer({"activity": POLL})
        self.assertEqual([path for path, _ in sent], ["/poll/answer"])
        self.assertEqual(lines, ['poll: 1 answered "Q"'])

    def test_an_answer_that_is_not_sent_is_counted_with_its_reason(self):
        for view, why in (({"activity": {**POLL, "round": "r2"}}, "saw another question"),
                          ({"activity": None}, "saw another question"),
                          ({"activity": {**POLL, "phase": "closed"}}, "saw it closed"),
                          ({"activity": POLL, "mine": {"picks": [0]}}, "had answered before")):
            with self.subTest(why):
                sent, lines, _ = self.answer(view)
                self.assertEqual(sent, [])
                self.assertEqual(lines, [f'poll: 0 answered "Q" (1 skipped: 1 {why})'])

    def test_any_exception_is_printed_and_counted(self):
        for problem, line, why, counts in (
                (KeyError("phase"), "FAILED guest 0: KeyError: 'phase'", "failed", (0, 1)),
                (refused(409, "stale"), "REFUSED guest 0: POST /hubs/deck/negotiate: 409 stale", "refused", (1, 0)),
                (hub.Lost("away"), "LOST guest 0: away", "lost the app", (0, 0))):
            with self.subTest(why):
                _, lines, crowd = self.answer(problem)
                self.assertEqual(lines, [line, f'poll: 0 answered "Q" (1 skipped: 1 {why})'])
                self.assertEqual((crowd.refused, crowd.failed), counts)

    def test_guests_who_never_got_to_it_are_counted(self):
        crowd = crowd_of(StubGuest(0), StubGuest(1, joined=False))
        crowd._question = guests.open_question(room_state(activity=POLL), None)
        with printed() as out:
            crowd._finish_question()
        self.assertEqual(out.getvalue(), 'poll: 0 answered "Q" (2 skipped: 1 hadn\'t got to it, 1 not connected)\n')

    def test_an_answer_counts_even_when_the_question_comes_back(self):
        guest = StubGuest(0)
        crowd = crowd_of(guest)
        question = guests.open_question(room_state(activity=POLL), None)
        crowd._answer(guest, question)
        guest.view = {"activity": POLL, "mine": {"picks": [0]}}
        crowd._answer(guest, question)
        self.assertEqual(crowd._outcomes["r1"], {0: guests.ANSWERED})

    def test_the_last_questions_answers_are_dropped_when_the_next_opens(self):
        guest = StubGuest(0)
        crowd = crowd_of(guest)
        old, new = (guests.Question(name, "poll", name, POLL) for name in ("old", "new"))
        acted = []
        crowd._question = new
        crowd._due = [(0, guest, lambda _: acted.append("old"), old), (0, guest, lambda _: acted.append("new"), new),
                      (0, guest, lambda _: acted.append("name"), None)]
        crowd._send_due()
        crowd._pool.shutdown(wait=True)
        self.assertEqual((sorted(acted), crowd._due), (["name", "new"], []))


class Rejoining(unittest.TestCase):
    def test_one_guest_who_is_refused_waits_and_the_others_go_on(self):
        for problem, wait in ((refused(503), 1), (refused(502), 1), (refused(429), 30),
                              (refused(0, "too_many_attempts"), 30), (hub.Lost("away"), 1), (KeyError("x"), 1)):
            with self.subTest(str(problem)), printed() as out:
                unlucky, other = StubGuest(0, joined=False, joins=[problem]), StubGuest(1, joined=False)
                crowd = crowd_of(unlucky, other)
                crowd._rejoin()
                crowd._rejoin()
                self.assertEqual((unlucky.tried, unlucky.joined, other.joined, crowd._room.ended), (1, False, True, False))
                self.assertIn(f"guest 0, who tries to join again in {wait} s: ", out.getvalue())
                later = time.monotonic() + wait
                with mock.patch.object(guests.time, "monotonic", lambda: later):
                    crowd._rejoin()
                self.assertTrue(unlucky.joined)

    def test_the_wait_doubles_up_to_half_a_minute(self):
        retry = guests.Retry()
        self.assertEqual([retry.failed(hub.Lost("away")) for _ in range(7)], [1, 2, 4, 8, 16, 30, 30])
        self.assertFalse(retry.due())

    def test_a_code_that_is_gone_is_tried_once(self):
        first, second = (StubGuest(number, joined=False, joins=[refused(0, "no_session")]) for number in range(2))
        crowd = crowd_of(first, second)
        with printed():
            crowd._rejoin()
        self.assertEqual((first.tried, second.tried, crowd._room.ended), (1, 0, True))

    def test_a_slow_join_holds_up_nobodys_answer(self):
        slow, other = StubGuest(0, joined=False), StubGuest(1)
        slow.join = lambda hear: time.sleep(3)
        crowd = crowd_of(slow, other, state=room_state(activity=POLL))
        with printed():
            crowd.follow(time.monotonic() + 0.7)
            crowd.leave()
        self.assertEqual(len(other.sent), 1)

    def test_nobody_joins_again_once_the_guests_leave(self):
        guest = StubGuest(0, joined=False)
        crowd = crowd_of(guest)
        crowd.leave()
        started = time.monotonic()
        crowd._keep_joined()
        crowd._rejoin()
        self.assertEqual(guest.tried, 0)
        self.assertLess(time.monotonic() - started, 0.5)


class Connection(unittest.TestCase):
    def guest(self):
        return hub.Guest("http://127.0.0.1:1", "123456", 0, "0" * 32)

    def test_an_answer_that_is_not_json_is_a_lost_connection(self):
        guest = self.guest()
        guest.joined = True
        with mock.patch.object(guest, "_send", lambda *_, **__: "<html>"):
            with self.assertRaisesRegex(hub.Lost, "isn't JSON"):
                guest.call("GET", "/poll")
            with self.assertRaisesRegex(hub.Lost, "isn't JSON"):
                guest.join(None)

    def test_a_listener_that_breaks_leaves_the_guest_dropped(self):
        guest = self.guest()
        guest.joined, guest._connection = True, "here"
        with self.assertRaises(KeyError):
            guest._listen("here", [{"type": hub.INVOCATION}], None)
        self.assertFalse(guest.joined)


class Command(unittest.TestCase):
    def run_with(self, deck, **more):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder, "deck.json")
            path.write_text(deck)
            with mock.patch.object(sys, "argv", ["guests.py", "--deck", str(path), "--guests", "3"]), \
                    mock.patch.object(guests.signal, "signal"), printed(), \
                    mock.patch.object(guests, "Guest", **more) as made, self.assertRaises(SystemExit) as stopped:
                guests.main()
        self.assertNotIn("\n", stopped.exception.code)
        return made, stopped.exception.code

    def test_a_site_that_is_not_local_gets_no_guests(self):
        made, said = self.run_with(json.dumps({"url": "https://slides.example.com", "code": "1"}))
        self.assertIn("https://slides.example.com is not on this computer", said)
        made.assert_not_called()

    def test_a_deck_file_that_can_not_be_read_is_one_line(self):
        for deck in ("", "[]", "{}"):
            with self.subTest(deck):
                self.assertIn("isn't a deck file", self.run_with(deck)[1])

    def test_a_wrong_code_is_one_miss(self):
        people = [StubGuest(number, joined=False, joins=[refused(0, "no_session")]) for number in range(3)]
        _, said = self.run_with('{"url": "http://127.0.0.1:1", "code": "1"}', side_effect=people)
        self.assertIn("no_session", said)
        self.assertEqual([person.tried for person in people], [1, 0, 0])


if __name__ == "__main__":
    unittest.main()

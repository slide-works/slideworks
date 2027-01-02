import http.server
import json
import pathlib
import re
import sys
import tempfile
import threading
import unittest
from unittest import mock

DEMO = pathlib.Path(__file__).resolve().parents[1]
LAYOUTS = DEMO.parents[1] / "src" / "contracts" / "layouts"
sys.path.insert(0, str(DEMO))

import deck  # noqa: E402
import hub  # noqa: E402
import local  # noqa: E402
import mcp  # noqa: E402

ORDER = ["join", "poll", "scales", "ranking", "points", "grid", "guess", "pin", "word-cloud", "open-text", "timer",
         "quiz"]
# upload_image gives the picture its id while the deck is made.
UPLOADED = {"pin": {"image.image": "img_sample"}}


def contract(layout):
    """The slot table of src/contracts/layouts/<layout>.md: {path: (kind, required, limits)}."""
    rows = {}
    for line in (LAYOUTS / f"{layout}.md").read_text(encoding="utf-8").splitlines():
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if line.startswith("| `"):
            rows[cells[0].strip("`")] = (cells[1], cells[2] == "yes", cells[3])
    return rows


def problems(layout, slots):
    """What the layout's contract says against these slots."""
    return _object_problems(contract(layout), slots, "")


def _object_problems(rows, value, prefix):
    here = {path[len(prefix):]: path for path in rows if path.startswith(prefix)
            and not re.search(r"[.\[]", path[len(prefix):])}
    found = [f"{prefix}{name}: not a slot" for name in value if name not in here]
    for name, path in here.items():
        if name in value:
            found += _value_problems(rows, path, value[name])
        elif rows[path][1]:
            found.append(f"{path}: required")
    return found


def _value_problems(rows, path, value):
    kind, _, limits = rows[path]
    if kind.startswith("image"):
        return _object_problems(rows, value, path + ".")
    if kind.startswith("list of"):
        low, high = map(int, re.search(r"(\d+)–(\d+) items", limits).groups())
        found = [] if low <= len(value) <= high else [f"{path}: {len(value)} items"]
        if kind == "list of object":
            return found + [p for item in value for p in _object_problems(rows, item, path + "[].")]
        longest = int(re.search(r"each up to (\d+) chars", limits).group(1))
        if len({item.strip().lower() for item in value}) != len(value):
            found.append(f"{path}: two items match")
        return found + [f"{path}: '{item}' is too long" for item in value if not 0 < len(item) <= longest]
    if kind == "text":
        longest = int(re.search(r"up to (\d+) chars", limits).group(1))
        return [] if isinstance(value, str) and 0 < len(value) <= longest else [f"{path}: too long or empty"]
    if kind == "whole number":
        low, high = (int(n.replace(",", "")) for n in re.match(r"([\d,]+) to ([\d,]+)", limits).groups())
        return [] if type(value) is int and low <= value <= high else [f"{path}: {value} is out of range"]
    if kind == "true or false":
        return [] if isinstance(value, bool) else [f"{path}: not true or false"]
    words = re.findall(r"`([^`]+)`", kind)
    if not words:
        raise AssertionError(f"{path}: this test doesn't know the kind '{kind}'")
    return [] if value in words else [f"{path}: '{value}' is not one of {words}"]


def with_picture(slide):
    slots = json.loads(json.dumps(slide["slots"]))
    for path, value in UPLOADED.get(slide["layout"], {}).items():
        outer, inner = path.split(".")
        slots[outer][inner] = value
    return slots


def slide_of(layout):
    return next(slide for slide in deck.SLIDES if slide["layout"] == layout)


class SlideTests(unittest.TestCase):
    def test_layouts_are_in_the_order_the_demo_films_them(self):
        self.assertEqual(ORDER, [slide["layout"] for slide in deck.SLIDES])

    def test_every_slide_fits_its_contract(self):
        for slide in deck.SLIDES:
            with self.subTest(slide["layout"]):
                self.assertEqual([], problems(slide["layout"], with_picture(slide)))

    def test_no_two_slides_ask_the_same_thing(self):
        titles = [deck.slide_title(slide).lower() for slide in deck.SLIDES]
        self.assertEqual(len(titles), len(set(titles)))

    def test_slides_that_hide_their_results_show_them_live(self):
        for layout in ("grid", "guess", "pin"):
            self.assertEqual("live", slide_of(layout)["poll"]["results"], layout)

    def test_the_real_number_can_be_guessed(self):
        guess = slide_of("guess")
        self.assertTrue(guess["slots"]["lowest"] <= guess["poll"]["answer"] <= guess["slots"]["highest"])
        self.assertNotIn("answer", guess["slots"])

    def test_the_quiz_has_three_questions_a_leaderboard_and_an_answer_for_each(self):
        quiz = slide_of("quiz")
        questions = quiz["slots"]["questions"]
        self.assertEqual(3, len(questions))
        self.assertTrue(any(question.get("leaderboard") for question in questions[:-1]))
        self.assertNotIn("leaderboard", questions[-1])
        self.assertEqual(3, len(quiz["quiz"]["correct"]))
        for question, correct in zip(questions, quiz["quiz"]["correct"]):
            self.assertIn(correct, range(1, len(question.get("options", ["True", "False"])) + 1))


class ContractCheckTests(unittest.TestCase):
    """The check above says no when it should."""

    def test_names_what_is_wrong(self):
        good = slide_of("scales")["slots"]
        cases = {
            "question: required": {"statements": ["One"]},
            "colour: not a slot": {**good, "colour": "red"},
            "question: too long or empty": {**good, "question": "x" * 121},
            "statements: 9 items": {**good, "statements": [f"Number {n}" for n in range(9)]},
            "statements: two items match": {**good, "statements": ["Same", "same "]},
            "max: 11 is out of range": {**good, "max": 11},
        }
        for expected, slots in cases.items():
            with self.subTest(expected):
                self.assertEqual([expected], problems("scales", slots))

    def test_looks_inside_lists_and_pictures(self):
        quiz = {"title": "Quiz", "questions": [{"question": "Why?", "kind": "essay"}]}
        self.assertEqual(["questions[].kind: 'essay' is not one of ['pick', 'true-false']"], problems("quiz", quiz))
        pin = {"question": "Where?", "image": {"alt": "A board"}}
        self.assertEqual(["image.image: required"], problems("pin", pin))


class AnswerTests(unittest.TestCase):
    def test_reads_the_last_data_line(self):
        stream = 'event: message\ndata: {"result":{"content":[]}}\n\ndata: {"result":{"structuredContent":{"deck":"a1"}}}\n'
        self.assertEqual({"deck": "a1"}, mcp.read_answer("create_deck", stream))

    def test_a_refusal_keeps_the_tool_and_the_servers_words(self):
        stream = 'data: {"result":{"isError":true,"content":[{"type":"text","text":"poll.question: required"}]}}'
        with self.assertRaisesRegex(mcp.Refused, "^add_slide: poll.question: required$"):
            mcp.read_answer("add_slide", stream)


class StubAgent:
    """Answers as the app does, and refuses the layout named in refuses."""

    refuses = None
    unknown = None

    def __init__(self, url, name):
        self.url = url
        StubAgent.calls = []

    def sign_in(self, email, password):
        pass

    def connect(self):
        pass

    def upload(self, url, content, content_type):
        pass

    def api(self, method, path, body=None):
        self.calls.append((method, path))
        return {"decks": [{"id": "old", "title": deck.TITLE}, {"id": "other", "title": "Someone's talk"}],
                "code": "123456", "joinUrl": "https://join.example/123456"}

    def tool(self, name, arguments):
        if name == "add_slide" and arguments["layout"] == self.refuses:
            raise mcp.Refused(f"add_slide: {self.refuses}.question: required")
        if name == "add_slide" and arguments["layout"] == self.unknown:
            raise mcp.Refused(f"add_slide: layout: unknown layout '{self.unknown}' (known: title, poll)")
        if name == "add_slide" and self.unknown in arguments:
            raise mcp.Refused(f"add_slide: {self.unknown}: unknown argument")
        return {"deck": "new", "uploadUrl": "http://app/upload", "image": "img_1"}


class MakeDeckTests(unittest.TestCase):
    def make(self, refuses=None, draw=lambda: b"", unknown=None):
        with mock.patch.object(deck, "Agent", StubAgent), mock.patch.object(deck, "draw_board", draw), \
                mock.patch.object(StubAgent, "refuses", refuses), mock.patch.object(StubAgent, "unknown", unknown):
            return deck.make_deck("http://app", "sam@example.com", "x")

    def test_a_refusal_names_the_slide_and_starts_no_talk(self):
        with self.assertRaisesRegex(mcp.Refused, r"^slide 3 \(scales\): add_slide: scales.question: required$"):
            self.make(refuses="scales")
        self.assertFalse([path for _, path in StubAgent.calls if path.endswith("/live")])

    def test_an_older_copy_gets_the_slides_it_knows_and_says_which_are_left_out(self):
        whole = self.make()
        made = self.make(unknown="scales")
        self.assertEqual(([], ["scales"]), (whole["leftOut"], made["leftOut"]))
        # Guests and films go by these numbers, so they are the older deck's own.
        self.assertEqual([{**slide, "number": number} for number, slide in
                          enumerate([slide for slide in whole["slides"] if slide["layout"] != "scales"], 1)], made["slides"])

    def test_an_older_copy_leaves_out_a_slide_with_a_setting_it_does_not_know(self):
        made = self.make(unknown="timer")
        timed = [slide["layout"] for slide in deck.SLIDES if "timer" in slide]
        self.assertTrue(timed)
        self.assertEqual([layout if layout == "timer" else f"{layout} with timer" for layout in timed], made["leftOut"])
        self.assertEqual(len(deck.SLIDES) - len(timed), len(made["slides"]))

    def test_a_picture_that_can_not_be_drawn_names_the_slide(self):
        def draw():
            raise RuntimeError("no browser")
        with self.assertRaisesRegex(mcp.Refused, r"^slide 8 \(pin\): the picture can't be drawn: RuntimeError: no browser$"):
            self.make(draw=draw)

    def test_ends_the_talk_of_an_earlier_demo_deck_only_then_goes_live(self):
        self.make()
        self.assertEqual([("DELETE", "/api/decks/old/live"), ("POST", "/api/decks/new/live")],
                         [call for call in StubAgent.calls if call[1].endswith("/live")])

    def test_says_where_the_deck_is_and_what_is_on_each_slide(self):
        made = self.make()
        self.assertEqual({"url", "deck", "code", "joinUrl", "presenterUrl", "slides", "leftOut"}, set(made))
        self.assertEqual("http://app/decks/new/present", made["presenterUrl"])
        self.assertEqual({"number": 3, "layout": "scales", "title": "How ready are we for the next one?"},
                         made["slides"][2])

    def test_the_join_address_is_on_this_copy_even_when_the_slides_print_the_join_sites(self):
        # StubAgent answers as an app with SLIDEWORKS_JOIN_URL set: a film that opened that would be on the real site.
        self.assertEqual("http://app/j/123456", self.make()["joinUrl"])


class LocalOnlyTests(unittest.TestCase):
    def test_only_this_computer_is_local(self):
        for url in ("http://127.0.0.1:5130", "http://127.8.9.1", "https://localhost:5130/", "http://LOCALHOST",
                    "http://[::1]:5130"):
            self.assertTrue(local.is_local(url), url)
        for url in ("https://slides.example.com", "http://127.0.0.1.example.com", "http://127.0.0.1@example.com",
                    "http://10.0.0.5", "http://0.0.0.0:5130", "http://localhost.example.com", "http://[bad",
                    "127.0.0.1:5130", "ftp://localhost", ""):
            self.assertFalse(local.is_local(url), url)

    def test_an_address_the_app_names_elsewhere_is_not_called(self):
        agent = mcp.Agent("http://127.0.0.1:1", "x")
        with mock.patch.object(agent, "_agent") as sender:
            with self.assertRaisesRegex(mcp.Refused, "^https://example.com/up is not on this computer"):
                agent.upload("https://example.com/up", b"", "image/png")
        sender.open.assert_not_called()


class AnsweringApp(http.server.BaseHTTPRequestHandler):
    """Gives every request the same answer, or none."""

    def do_GET(self):
        if self.path == "/silent":
            return
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "/page")
            self.end_headers()
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"<html>\nnot JSON</html>")

    def log_message(self, *_):
        pass


class BadAnswerTests(unittest.TestCase):
    def setUp(self):
        self.app = http.server.ThreadingHTTPServer(("127.0.0.1", 0), AnsweringApp)
        threading.Thread(target=self.app.serve_forever, daemon=True).start()
        self.addCleanup(self.app.server_close)
        self.addCleanup(self.app.shutdown)
        self.url = f"http://127.0.0.1:{self.app.server_port}"
        self.agent = mcp.Agent(self.url, "x")

    def test_an_answer_that_is_not_json_says_so(self):
        with self.assertRaisesRegex(mcp.Refused, "^GET /page: the answer isn't JSON: '<html>"):
            self.agent.api("GET", "/page")
        with self.assertRaisesRegex(mcp.Refused, "^create_deck: the answer isn't JSON"):
            mcp.read_answer("create_deck", "data: <html>")

    def test_a_dropped_connection_or_a_timeout_says_so(self):
        with self.assertRaisesRegex(mcp.Refused, "/silent: Remote end closed"):
            self.agent.api("GET", "/silent")
        for problem in (TimeoutError("timed out"), ConnectionResetError("reset")):
            with mock.patch.object(self.agent, "_browser") as sender:
                sender.open.return_value.__enter__.return_value.read.side_effect = problem
                sender.open.return_value.read.side_effect = problem
                with self.assertRaisesRegex(mcp.Refused, f"/page: {problem}$"):
                    self.agent.api("GET", "/page")

    def test_guests_do_not_follow_a_redirect(self):
        guest = hub.Guest(self.url, "1", 0, "0" * 32)
        with self.assertRaisesRegex(hub.Refused, "^GET /redirect: 302"):
            guest._send("GET", "/redirect")


class CommandTests(unittest.TestCase):
    def run_with(self, url="http://127.0.0.1:1", out=None, **make):
        with tempfile.TemporaryDirectory() as folder:
            self.out = pathlib.Path(out or pathlib.Path(folder, "deck.json"))
            argv = ["deck.py", "--url", url, "--email", "a", "--password", "b", "--out", str(self.out)]
            with mock.patch.object(sys, "argv", argv), mock.patch.object(deck, "make_deck", **make) as made, \
                    self.assertRaises(SystemExit) as stopped:
                deck.main()
            self.assertFalse(self.out.exists(), "an empty file was left behind")
        self.assertNotIn("\n", stopped.exception.code)
        return made, stopped.exception.code

    def test_a_site_that_is_not_local_is_never_called(self):
        made, said = self.run_with(url="https://slides.example.com")
        self.assertIn("https://slides.example.com is not on this computer", said)
        made.assert_not_called()

    def test_a_file_that_can_not_be_written_stops_it_before_the_deck(self):
        made, said = self.run_with(out="/nonexistent/x.json")
        self.assertIn("--out can't be written", said)
        made.assert_not_called()

    def test_whatever_goes_wrong_is_one_line(self):
        for problem, expected in ((mcp.Refused("token: 400\nno"), "token: 400 no"),
                                  (KeyError("code"), "No deck was made: KeyError: 'code'")):
            self.assertEqual(expected, self.run_with(side_effect=problem)[1])

    def test_an_earlier_file_is_left_as_it_was(self):
        with tempfile.NamedTemporaryFile("w+") as earlier:
            earlier.write("old")
            earlier.flush()
            deck.check_writable(earlier.name)
            self.assertEqual("old", pathlib.Path(earlier.name).read_text())


if __name__ == "__main__":
    unittest.main()

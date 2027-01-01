import json
import pathlib
import re
import sys
import unittest
from unittest import mock

DEMO = pathlib.Path(__file__).resolve().parents[1]
LAYOUTS = DEMO.parents[1] / "src" / "contracts" / "layouts"
sys.path.insert(0, str(DEMO))

import deck  # noqa: E402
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
                "code": "123456", "joinUrl": "http://app/j/123456"}

    def tool(self, name, arguments):
        if name == "add_slide" and arguments["layout"] == self.refuses:
            raise mcp.Refused(f"add_slide: {self.refuses}.question: required")
        return {"deck": "new", "uploadUrl": "http://app/upload", "image": "img_1"}


class MakeDeckTests(unittest.TestCase):
    def make(self, refuses=None):
        with mock.patch.object(deck, "Agent", StubAgent), mock.patch.object(deck, "draw_board", lambda: b""), \
                mock.patch.object(StubAgent, "refuses", refuses):
            return deck.make_deck("http://app", "sam@example.com", "x")

    def test_a_refusal_names_the_slide_and_starts_no_talk(self):
        with self.assertRaisesRegex(mcp.Refused, r"^slide 3 \(scales\): add_slide: scales.question: required$"):
            self.make(refuses="scales")
        self.assertFalse([path for _, path in StubAgent.calls if path.endswith("/live")])

    def test_ends_the_talk_of_an_earlier_demo_deck_only_then_goes_live(self):
        self.make()
        self.assertEqual([("DELETE", "/api/decks/old/live"), ("POST", "/api/decks/new/live")],
                         [call for call in StubAgent.calls if call[1].endswith("/live")])

    def test_says_where_the_deck_is_and_what_is_on_each_slide(self):
        made = self.make()
        self.assertEqual({"url", "deck", "code", "joinUrl", "presenterUrl", "slides"}, set(made))
        self.assertEqual("http://app/decks/new/present", made["presenterUrl"])
        self.assertEqual({"number": 3, "layout": "scales", "title": "How ready are we for the next one?"},
                         made["slides"][2])


if __name__ == "__main__":
    unittest.main()

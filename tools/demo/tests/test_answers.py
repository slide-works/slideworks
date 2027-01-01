import collections
import pathlib
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import answers  # noqa: E402
import guests  # noqa: E402
import hub  # noqa: E402

ROOM = range(30)
SEEDS = range(20)

ASKS = {
    "scales": {"type": "scales", "min": 1, "max": 5},
    "ranking": {"type": "ranking", "find": "average"},
    "points": {"type": "points", "voting": "points"},
    "quadratic": {"type": "points", "voting": "quadratic"},
    "grid": {"type": "grid", "x": ["Low", "High"], "y": ["Low", "High"]},
    "guess": {"type": "guess", "lowest": 0, "highest": 1000},
    "pin": {"type": "pin"},
}


def room_values(name, count=4, seed=1, question="A question", ask=None):
    return [answers.values(answers.room_dice(seed, question), answers.guest_dice(seed, question, guest),
                           question, ask or ASKS[name], count) for guest in ROOM]


def every_value(name, counts=range(2, 9), **more):
    return [(count, values) for count in counts for seed in SEEDS
            for values in room_values(name, count, seed, **more)]


class ValidAnswers(unittest.TestCase):
    """The rules are the ones SlideWorks.Core's question types check an answer with."""

    def test_scales_give_each_statement_a_whole_score_on_the_scale(self):
        for low, high in ((1, 5), (0, 10)):
            ask = {"type": "scales", "min": low, "max": high}
            for count, values in every_value("scales", ask=ask):
                self.assertEqual(len(values), count)
                self.assertTrue(all(type(value) is int and low <= value <= high for value in values), values)

    def test_a_ranking_has_every_item_once(self):
        for count, values in every_value("ranking"):
            self.assertEqual(sorted(values), list(range(count)))

    def test_points_are_fives_that_total_100(self):
        for count, values in every_value("points"):
            self.assertEqual(len(values), count)
            self.assertEqual(sum(values), 100)
            self.assertTrue(all(value >= 0 and value % 5 == 0 for value in values), values)

    def test_quadratic_votes_cost_at_most_100(self):
        for count, values in every_value("quadratic"):
            self.assertEqual(len(values), count)
            self.assertTrue(all(0 <= value <= 10 for value in values), values)
            self.assertTrue(0 < sum(value * value for value in values) <= 100, values)

    def test_a_grid_has_a_place_for_each_idea_and_a_pin_has_one(self):
        for name, numbers in (("grid", 2), ("pin", None)):
            for count, values in every_value(name):
                self.assertEqual(len(values), count * numbers if numbers else 2)
                self.assertTrue(all(type(value) is int and 0 <= value <= 1000 for value in values), values)

    def test_a_guess_is_one_whole_number_in_the_range(self):
        for low, high in ((0, 1000), (1, 7), (-50, 50), (1995, 2005)):
            ask = {"type": "guess", "lowest": low, "highest": high}
            for _, values in every_value("guess", counts=[0], ask=ask):
                self.assertEqual(len(values), 1)
                self.assertTrue(type(values[0]) is int and low <= values[0] <= high, values)

    def test_a_poll_gets_one_option_or_up_to_the_most_it_allows(self):
        for most in (1, 3):
            sizes = set()
            for guest in range(200):
                picks = answers.picks(answers.room_dice(1, "q"), answers.guest_dice(1, "q", guest), 4, most)
                self.assertEqual(picks, sorted(set(picks)))
                self.assertTrue(all(0 <= pick < 4 for pick in picks))
                sizes.add(len(picks))
            self.assertEqual(sizes, set(range(1, most + 1)))

    def test_words_are_one_to_three_different_short_ones(self):
        for guest in range(300):
            words = answers.words(answers.room_dice(1, "q"), answers.guest_dice(1, "q", guest))
            self.assertTrue(1 <= len(words) <= 3)
            self.assertEqual(len({word.lower() for word in words}), len(words))
            self.assertTrue(all(0 < len(word) <= 25 for word in words))

    def test_sentences_fit_and_a_room_of_thirty_repeats_none(self):
        for question, bank in answers.SENTENCES.items():
            said = [answers.sentence(answers.room_dice(1, question), question, guest) for guest in ROOM]
            self.assertEqual(len(set(said)), len(ROOM))
            self.assertTrue(all(0 < len(text) <= 200 for text in bank))
        self.assertIn(answers.sentence(answers.room_dice(1, "Else?"), "Else?", 99), answers.GENERAL_SENTENCES)

    def test_names_are_different_and_fit(self):
        self.assertEqual(len({name.lower() for name in answers.NAMES}), len(answers.NAMES))
        self.assertTrue(all(0 < len(name) <= 20 for name in answers.NAMES))


class LikePeople(unittest.TestCase):
    def test_the_same_seed_gives_the_same_room_and_another_seed_another(self):
        for name in ASKS:
            self.assertEqual(room_values(name), room_values(name))
            self.assertNotEqual(room_values(name), room_values(name, seed=2))

    def test_a_poll_has_one_clear_winner_and_some_spread(self):
        question = "How did last quarter feel?"
        votes = collections.Counter(
            answers.picks(answers.room_dice(1, question), answers.guest_dice(1, question, guest), 4)[0]
            for guest in ROOM).most_common()
        self.assertGreaterEqual(votes[0][1], votes[1][1] + 3)
        self.assertGreaterEqual(len(votes), 3)

    def test_the_guesses_gather_round_the_real_number(self):
        question, real = next(iter(answers.NUMBERS.items()))
        for seed in SEEDS:
            guessed = sorted(values[0] for values in room_values("guess", 0, seed, question))
            self.assertLess(abs(guessed[15] - real), 110)
            self.assertGreater(guessed[-1] - guessed[0], 200)

    def test_the_pins_gather_on_the_full_column(self):
        question = "Where does work get stuck?"
        for seed in SEEDS:
            on_it = [x for x, _ in room_values("pin", 0, seed, question) if 600 < x < 800]
            self.assertGreater(len(on_it), 12)

    def test_the_cloud_has_a_word_many_guests_send(self):
        for seed in SEEDS:
            counts = collections.Counter(word for guest in ROOM for word in answers.words(
                answers.room_dice(seed, "q"), answers.guest_dice(seed, "q", guest)))
            self.assertGreaterEqual(counts.most_common(1)[0][1], 6)
            self.assertGreaterEqual(len(counts), 8)

    def test_a_quiz_has_right_and_wrong_answers(self):
        for question, right in answers.RIGHT.items():
            picked = [answers.quiz_pick(answers.room_dice(1, question), answers.guest_dice(1, question, guest),
                                        question, right + 2, answers.skill(1, guest)) for guest in ROOM]
            self.assertTrue(all(0 <= pick < right + 2 for pick in picked))
            self.assertGreater(picked.count(right), 15)
            self.assertLess(picked.count(right), 30)


class WhichQuestion(unittest.TestCase):
    """guests.open_question: when the room may answer, and what."""

    def state(self, layout="poll", activity=None):
        return {"phase": "live", "current": {"index": 3, "layout": layout}, "activity": activity}

    def ask(self, state, view=None):
        return guests.open_question(state, lambda slide: {**view, "slide": slide})

    def test_a_poll_is_answered_only_while_it_is_open(self):
        activity = {"round": "r", "phase": "open", "question": "Q", "options": ["a", "b"], "pick": "one"}
        self.assertEqual(self.ask(self.state(activity=activity)).kind, "poll")
        for phase in ("draft", "closed"):
            self.assertIsNone(self.ask(self.state(activity={**activity, "phase": phase})))
        self.assertIsNone(self.ask({**self.state(activity=activity), "phase": "lobby"}))

    def test_a_quiz_goes_by_its_own_phase(self):
        quiz = {"phase": "ready", "limit": 20}
        activity = {"round": "r", "phase": "open", "question": "Q", "options": ["a", "b"], "quiz": quiz}
        self.assertIsNone(self.ask(self.state("quiz", activity)))
        found = self.ask(self.state("quiz", {**activity, "phase": "draft", "quiz": {**quiz, "phase": "open"}}))
        self.assertEqual((found.kind, found.limit), ("quiz", 20))

    def test_an_open_slide_is_read_from_its_own_route(self):
        view = {"round": "r", "phase": "open", "question": "Q"}
        for layout, kind in (("word-cloud", "cloud"), ("open-text", "text")):
            found = self.ask(self.state(layout), view)
            self.assertEqual((found.kind, found.slide), (kind, 3))
            self.assertIsNone(self.ask(self.state(layout), {**view, "phase": "draft"}))

    def test_other_slides_have_nothing_to_answer(self):
        self.assertIsNone(self.ask(self.state("timer")))

    def test_a_state_older_than_the_last_one_changes_nothing(self):
        room = guests.Room({"phase": "live", "seq": 5})
        room.hear({"type": "audienceState", "phase": "ended", "seq": 4})
        self.assertEqual((room.state["seq"], room.ended), (5, False))
        room.hear({"type": "audienceState", "phase": "ended", "seq": 6})
        self.assertTrue(room.ended)


class NotJoined(unittest.TestCase):
    def test_a_guest_who_has_not_joined_sends_nothing(self):
        guest = hub.Guest("http://127.0.0.1:1", "123456", 0, "0" * 32)
        with mock.patch.object(hub.urllib.request, "urlopen") as sent:
            with self.assertRaises(hub.Lost):
                guest.call("PUT", "/poll/answer", {})
        sent.assert_not_called()


if __name__ == "__main__":
    unittest.main()

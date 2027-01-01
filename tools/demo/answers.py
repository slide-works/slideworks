"""What the scripted guests answer: valid for every question type, and spread the way a real room's answers are.

Every function takes its dice, so the same seed gives the same room. room_dice is the room's shared taste (the option
most people like); guest_dice is one guest's own view of it.
"""
import math
import random

from deck import SLIDES

FAR_END = 1000
BUDGET = 100
STEP = 5
MOST_VOTES = 10

NAMES = ["Maya", "Leo", "Priya", "Tom", "Aisha", "Noah", "Chloe", "Kenji", "Zara", "Ben", "Lucia", "Omar", "Freya",
         "Mateo", "Hana", "Jack", "Nina", "Ravi", "Ella", "Samir", "Greta", "Theo", "Mei", "Callum", "Ines", "Felix",
         "Amara", "Oscar", "Lena", "Diego", "Ruby", "Arjun", "Sofia", "Finn", "Yuki", "Grace", "Hugo", "Nadia", "Max",
         "Iris"]

WORDS = ["Curious", "Friendly", "Busy", "Honest", "Focused", "Brave", "Creative", "Calm", "Helpful", "Funny", "Growing",
         "Kind", "Determined", "Tired", "Patient", "Loud", "Scrappy", "Hopeful"]

SENTENCES = {
    "What should we stop doing?": [
        "Meetings that could be a message",
        "Starting new work before the last thing ships",
        "Releasing on Friday afternoons",
        "Status updates nobody reads",
        "Changing priorities halfway through a sprint",
        "Booking meetings over lunch",
        "Saying yes to every customer request",
        "Writing the same report twice",
        "Waiting a week for a review",
        "Planning more than we can finish",
        "Inviting ten people when three would do",
        "Leaving the tests until the end",
        "Keeping decisions in private chats",
        "Fixing things by hand every month",
        "Answering messages at midnight",
        "Running two projects with the same people",
        "Guessing what customers want",
        "Long email threads",
        "Skipping the retro when we are busy",
        "Building features without talking to support",
        "Daily stand-ups that last half an hour",
        "Polishing things nobody uses",
        "Setting dates before we know the work",
        "Hiding bad news until the last day",
        "Copying data between spreadsheets",
        "Having three places for the same notes",
        "Redesigning the home page every quarter",
        "Doing urgent work that isn't urgent",
        "Onboarding new people without a plan",
        "Ignoring the small bugs",
        "Asking for estimates to the hour",
        "Meetings with no agenda",
        "Testing only on new phones",
        "Letting one person hold all the knowledge",
        "Apologising for taking holidays",
        "Keeping old features alive for one customer",
        "Approving everything in a committee",
        "Presenting slides nobody asked for",
        "Chasing every new tool",
        "Calling everything top priority",
    ],
}

GENERAL_SENTENCES = [
    "More time to talk it through", "I'd like to see an example first", "Keep it simple and start small",
    "Ask the people who use it every day", "It works well for my team", "Not sure yet, but I'm interested",
    "Clearer goals would help a lot", "Let's try it for a month", "Less process, more trust",
    "We should write this down", "I learned something new today", "Share the plan earlier",
    "It depends on how much time we have", "Start with the biggest problem", "Give people a choice",
    "Celebrate the small wins", "Make it easier to ask for help", "Do fewer things better",
    "Check back in two weeks", "I agree with what was said earlier",
]

# The demo deck's picture is a board; its Review column is the full one, and Building is next to it.
PLACES = {"Where does work get stuck?": [(695, 420), (500, 330)]}


def _slots(layout):
    return [(slide, slide["slots"]) for slide in SLIDES if slide["layout"] == layout]


# What the demo deck's own questions have as their right answers. A guest is never told one, so for any other deck the
# room settles on an answer of its own.
NUMBERS = {slots["question"]: slide["poll"]["answer"] for slide, slots in _slots("guess")}
RIGHT = {asked["question"]: right - 1
         for slide, slots in _slots("quiz")
         for asked, right in zip(slots["questions"], slide["quiz"]["correct"])}


def room_dice(seed, question):
    return random.Random(f"{seed}|{question}")


def guest_dice(seed, question, guest):
    return random.Random(f"{seed}|{question}|{guest}")


def picks(room, guest, count, most=1):
    """Option positions for a poll: the room's favourite gets about half, and every option has a chance."""
    weights = _weights(room, count)
    wanted = guest.randint(1, min(most, count))
    chosen = set()
    while len(chosen) < wanted:
        chosen.add(guest.choices(range(count), weights)[0])
    return sorted(chosen)


def quiz_pick(room, guest, question, count, skill):
    """One option: the right one as often as the guest's skill, from 0 to 1."""
    right = RIGHT.get(question)
    if right is None:
        right = room.randrange(count)
    if guest.random() < skill:
        return right
    return guest.choice([option for option in range(count) if option != right])


def skill(seed, guest):
    """How often this guest is right in a quiz. It is the same for every question, so the leaderboard has a story."""
    return random.Random(f"{seed}|skill|{guest}").uniform(0.45, 0.95)


def values(room, guest, question, ask, count):
    """The values of a question with an "ask", as the app takes them. count is its number of texts."""
    kind = ask["type"]
    if kind == "scales":
        return _scores(room, guest, count, ask["min"], ask["max"])
    if kind == "ranking":
        return _order(room, guest, count)
    if kind == "points":
        return _votes(room, guest, count) if ask["voting"] == "quadratic" else _points(room, guest, count)
    if kind == "grid":
        return [value for centre in _corners(room, count) for value in _near(guest, centre, 75)]
    if kind == "guess":
        return [_guess(room, guest, question, ask["lowest"], ask["highest"])]
    if kind == "pin":
        return _pin(room, guest, question)
    raise ValueError(f"The guests can't answer a '{kind}' question.")


def words(room, guest):
    """One to three different words. A few are on many phones, so the cloud has big words and small ones."""
    bank = room.sample(WORDS, len(WORDS))
    weights = [1 / (place + 1) for place in range(len(bank))]
    wanted = guest.choices([1, 2, 3], [5, 3, 2])[0]
    chosen = []
    while len(chosen) < wanted:
        word = guest.choices(bank, weights)[0]
        if word not in chosen:
            chosen.append(word)
    return chosen


def sentence(room, question, guest):
    """One short answer. Guests differ until there are more guests than sentences."""
    bank = SENTENCES.get(question, GENERAL_SENTENCES)
    return room.sample(bank, len(bank))[guest % len(bank)]


def _weights(room, count):
    """How much the room likes each option: 1 for the favourite, and about half as much for each next one."""
    places = room.sample(range(count), count)
    return [0.5 ** place for place in places]


def _clamp(value, low, high):
    return max(low, min(high, round(value)))


def _scores(room, guest, count, low, high):
    # Evenly apart and then mixed, so no two statements end up with the same average.
    middles = room.sample([0.35 + 0.5 * (i + 0.5) / count for i in range(count)], count)
    return [_clamp(guest.gauss(low + middle * (high - low), 0.17 * (high - low)), low, high) for middle in middles]


def _order(room, guest, count):
    places = room.sample(range(count), count)
    felt = [guest.gauss(place, 1.1) for place in places]
    return sorted(range(count), key=felt.__getitem__)


def _felt(room, guest, count):
    return [weight * math.exp(guest.gauss(0, 0.5)) for weight in _weights(room, count)]


def _points(room, guest, count):
    """The 100 points in fives, shared out by how much the guest likes each option."""
    felt = _felt(room, guest, count)
    steps = BUDGET // STEP
    exact = [steps * weight / sum(felt) for weight in felt]
    given = [int(share) for share in exact]
    by_remainder = sorted(range(count), key=lambda i: given[i] - exact[i])
    for option in by_remainder[:steps - sum(given)]:
        given[option] += 1
    return [steps * STEP for steps in given]


def _votes(room, guest, count):
    """Votes whose squares add up to at most 100, bought one at a time where the guest still wants one most."""
    felt = _felt(room, guest, count)
    votes = [0] * count
    while True:
        option = max(range(count), key=lambda i: felt[i] / (votes[i] + 1))
        votes[option] += 1
        if sum(vote * vote for vote in votes) > BUDGET:
            votes[option] -= 1
            return votes


def _corners(room, count):
    """A middle for each idea on the grid: a different quarter each, for the first four."""
    quarters = [(x, y) for x in (260, 740) for y in (260, 740)]
    middles = []
    while len(middles) < count:
        middles += room.sample(quarters, 4)
    return [(x + room.randint(-70, 70), y + room.randint(-70, 70)) for x, y in middles[:count]]


def _near(guest, centre, spread):
    return [_clamp(guest.gauss(middle, spread), 0, FAR_END) for middle in centre]


def _pin(room, guest, question):
    places = PLACES.get(question) or [(room.randint(200, 800), room.randint(200, 800)) for _ in range(2)]
    roll = guest.random()
    if roll < 0.1:
        return [guest.randint(80, 920), guest.randint(150, 900)]
    return _near(guest, places[0] if roll < 0.75 else places[1], 50)


def _guess(room, guest, question, lowest, highest):
    span = highest - lowest
    middle = NUMBERS.get(question, lowest + span * room.uniform(0.35, 0.65))
    guessed = guest.gauss(middle, 0.13 * span)
    if span >= 200:
        # People say 400 or 450, not 437.
        guessed = round(guessed / 10) * 10
    return _clamp(guessed, lowest, highest)

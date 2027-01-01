"""Makes a live SlideWorks deck with every question type, for a demo to film.

demo-python tools/demo/deck.py --url http://127.0.0.1:5130 --email sam@example.com --password demo-password \\
  --out demo-deck.json

Prints READY and the presenter's address, and writes the deck's addresses and slides to --out.
"""
import argparse
import json
import os
import re
import sys

from local import is_local, not_local, one_line
from mcp import Agent, Refused
from picture import ALT, draw_board

PRESENTER = "Sam Rivera"
TITLE = "Planning our next quarter"
PALETTE = "midnight"
LIVE = {"results": "live"}

# The slides in order, as add_slide takes them. The pin slide's picture id is filled in once it is uploaded.
SLIDES = [
    {"layout": "join", "slots": {"kicker": "Join on your phone"}},
    {"layout": "poll", "slots": {
        "question": "How did last quarter feel?",
        "options": ["Smooth sailing", "Busy but good", "Too many surprises", "A bit of a slog"]}},
    {"layout": "scales", "slots": {
        "question": "How ready are we for the next one?",
        "statements": ["Our goals are clear", "We have the people we need", "We can say no to extra work",
                       "Releases feel safe"],
        "minLabel": "Not yet", "maxLabel": "Totally"}},
    {"layout": "ranking", "slots": {
        "question": "What should we build first?",
        "items": ["Faster search", "Team accounts", "Calendar sync", "Price alerts"]}},
    {"layout": "points", "slots": {
        "question": "Where should our time go?",
        "options": ["New features", "Fixing bugs", "Speed", "Learning"]}},
    {"layout": "grid", "poll": LIVE, "slots": {
        "question": "Which small ideas are worth it?",
        "items": ["Gift cards", "Weekly digest", "Map view", "Group bookings"],
        "x": ["Low effort", "High effort"],
        "y": ["Low value", "High value"]}},
    {"layout": "guess", "poll": {**LIVE, "answer": 412}, "slots": {
        "question": "How many support emails did we get last month?",
        "lowest": 0, "highest": 1000}},
    {"layout": "pin", "poll": LIVE, "slots": {
        "question": "Where does work get stuck?",
        "image": {"alt": ALT}}},
    {"layout": "word-cloud", "slots": {"question": "Our team in one word?"}},
    {"layout": "open-text", "slots": {"question": "What should we stop doing?"}},
    {"layout": "timer", "timer": {"minutes": 1}, "slots": {
        "headline": "Talk in pairs",
        "instruction": "Agree on the one thing we must finish this quarter.",
        "done": "Time's up. Who wants to go first?"}},
    {"layout": "quiz", "quiz": {"correct": [2, 1, 3]}, "slots": {
        "title": "Who was paying attention?",
        "questions": [
            {"question": "What did we ship last month?",
             "options": ["Gift cards", "Dark mode", "Map view"]},
            {"question": "We have more mobile than desktop users.", "kind": "true-false", "leaderboard": True},
            {"question": "When does the new quarter start?",
             "options": ["This Friday", "Next Wednesday", "On Monday", "In two weeks"]},
        ]}},
]


def slide_title(slide):
    slots = slide["slots"]
    return next(slots[name] for name in ("question", "headline", "title", "kicker") if name in slots)


def main():
    parser = argparse.ArgumentParser(description="Makes a live SlideWorks deck with every question type.")
    for name in ("--url", "--email", "--password", "--out"):
        parser.add_argument(name, required=True)
    args = parser.parse_args()
    if not is_local(args.url):
        sys.exit(not_local(args.url))
    try:
        check_writable(args.out)
        made = make_deck(args.url, args.email, args.password)
        with open(args.out, "w", encoding="utf-8") as out:
            json.dump(made, out, indent=2)
    except Refused as refused:
        sys.exit(one_line(refused))
    except OSError as error:
        sys.exit(one_line(f"--out can't be written: {error}"))
    except Exception as error:
        # Nobody is watching the run, so whatever else goes wrong is one line too.
        sys.exit(one_line(f"No deck was made: {type(error).__name__}: {error}"))
    if made["leftOut"]:
        print("LEFT OUT, this copy doesn't know them:", ", ".join(made["leftOut"]))
    print("READY", made["presenterUrl"])


def check_writable(path):
    """Raises OSError when the file can't be written. Leaves an earlier file as it was, and no empty one behind."""
    new = not os.path.exists(path)
    with open(path, "a", encoding="utf-8"):
        pass
    if new:
        os.remove(path)


def make_deck(url, email, password):
    agent = Agent(url, "SlideWorks demo")
    agent.sign_in(email, password)
    agent.connect()
    # Both are needed: the app saves the name and the colour together.
    agent.api("PUT", "/api/me/profile", {"name": PRESENTER, "colour": "blue"})

    earlier = [deck["id"] for deck in agent.api("GET", "/api/decks")["decks"] if deck["title"] == TITLE]
    deck = agent.tool("create_deck", {"title": TITLE, "author": PRESENTER, "palette": PALETTE})["deck"]
    slides, left_out = [], []
    for number, slide in enumerate(SLIDES, 1):
        try:
            add_slide(agent, deck, slide)
            slides.append(slide)
        except Refused as refused:
            if unknown := re.search(r"(\w+): unknown (layout|argument)", str(refused)):
                # An older copy, started to film how things were: it gets the slides it knows.
                left_out.append(slide["layout"] if unknown[1] in ("layout", slide["layout"]) else f"{slide['layout']} with {unknown[1]}")
                continue
            raise Refused(f"slide {number} ({slide['layout']}): {refused}") from refused

    for talk in earlier:
        agent.api("DELETE", f"/api/decks/{talk}/live")
    live = agent.api("POST", f"/api/decks/{deck}/live")
    return {
        "url": agent.url,
        "deck": deck,
        "code": live["code"],
        # The app's own join address may be the real join site's (SLIDEWORKS_JOIN_URL), and no phone here may open that.
        "joinUrl": f"{agent.url}/j/{live['code']}",
        "presenterUrl": f"{agent.url}/decks/{deck}/present",
        "slides": [{"number": number, "layout": slide["layout"], "title": slide_title(slide)}
                   for number, slide in enumerate(slides, 1)],
        "leftOut": left_out,
    }


def add_slide(agent, deck, slide):
    if "image" in slide["slots"]:
        upload = agent.tool("upload_image", {"deck": deck, "name": "product-board.png", "contentType": "image/png"})
        try:
            picture = draw_board()
        except Exception as error:
            # Playwright's own errors, or Playwright not being there at all.
            raise Refused(f"the picture can't be drawn: {type(error).__name__}: {error}") from error
        agent.upload(upload["uploadUrl"], picture, "image/png")
        image = {**slide["slots"]["image"], "image": upload["image"]}
        slide = {**slide, "slots": {**slide["slots"], "image": image}}
    agent.tool("add_slide", {"deck": deck, **slide})


if __name__ == "__main__":
    main()

"""Draws the picture for the pin slide: a team's product board, with one column visibly fuller than the rest."""

WIDTH, HEIGHT = 1920, 1080
ALT = "A product board with five columns: Ideas, Ready, Building, Review and Shipped. Review holds the most cards."

# None of these cards is an option on another slide: a room can't vote on building what already shipped.
COLUMNS = [
    ("Ideas", "#8c97ad", ["Loyalty points", "Trip notes", "Shared lists"]),
    ("Ready", "#7b95ff", ["Saved trips", "Reminders"]),
    ("Building", "#fbbf24", ["New home page", "Invoices"]),
    ("Review", "#fb923c", ["Refund flow", "New sign-up", "Seat picker", "Help centre", "Photo upload"]),
    ("Shipped", "#4ade80", ["Dark mode", "Receipts"]),
]

STYLE = """
* { box-sizing: border-box; margin: 0 }
body { width: 1920px; height: 1080px; padding: 48px; background: #e9edf6; color: #111827;
  font: 600 30px Inter, 'Helvetica Neue', Arial, sans-serif; display: flex; gap: 28px }
section { flex: 1; background: #f7f8fc; border-radius: 24px; padding: 28px 22px }
h2 { font-size: 36px; display: flex; align-items: center; gap: 14px; margin: 0 6px 26px }
h2 i { width: 20px; height: 20px; border-radius: 50% }
h2 span { margin-left: auto; color: #5b6474; font-size: 30px }
article { background: #fff; border-radius: 16px; padding: 24px; margin-bottom: 20px; height: 142px;
  border-left: 8px solid; box-shadow: 0 2px 8px #1118271f }
article b { display: block; height: 12px; width: 62%; margin-top: 24px; border-radius: 6px; background: #d5dbe8 }
"""


def board_html():
    columns = "".join(
        f'<section><h2><i style="background:{colour}"></i>{name}<span>{len(cards)}</span></h2>'
        + "".join(f'<article style="border-color:{colour}">{card}<b></b></article>' for card in cards)
        + "</section>"
        for name, colour, cards in COLUMNS)
    return f"<!doctype html><style>{STYLE}</style><body>{columns}</body>"


def draw_board():
    """The board as PNG bytes."""
    # Imported here so the unit tests run without Playwright.
    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        page.set_content(board_html())
        png = page.screenshot()
        browser.close()
    return png

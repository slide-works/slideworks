# Slide previews and share cards

- **Previews are rendered by the agent.** `preview_deck` returns one render URL template (with `{slide}` in it), the player URL, the share
  card URL, the rendered images, the findings for those slides and instructions. `check_deck` returns the same findings without the images. What each finding means and how to fix it: [`agent-checks.md`](agent-checks.md). The agent screenshots each URL at 1920×1080 in its own headless Chromium. The
  instructions pin Playwright 1.62.0 and install only what's needed (`npx -y playwright@1.62.0 install --only-shell
  chromium`). The server renders no slides.
- **A page is previewed on the agent's computer.** `try_page` takes a page, unsaved text or both, and a template, and
  returns the steps, the address of the draft page (`/render/draft`) and a `preview.mjs` script. It makes no deck and
  stores nothing. The agent writes `slides.json` and its image files into `slideworks-previews/<short-name>/`, and the
  script opens the draft page, gives it those files, screenshots each slide and writes `index.html`. The draft page
  sends the slides to `POST /api/render/draft` to be checked and dressed in the template; image files are never sent,
  only their names. Nothing about the call is written to the database, the blob store or a log. The script uses a
  Chrome, Edge or Chromium already on the computer and downloads the headless shell only when there is none.
- **The share card is rendered by the server.** `GET /api/cards/{id}.png` is anonymous and returns a 1200×630 PNG for
  link previews. Only a deck shared by link gets its own card, with its title. A private deck, a named-viewer deck or an
  unknown id gets the generic card and never starts a deck render. If the renderer is unavailable or times out, the
  route answers 503 with `Retry-After`. If a deck's card fails to render (for example a broken logo), the route serves
  the generic card. `GET /d/{id}/{slug}` serves the player with Open Graph tags that point at the card.
- **The image carries Chromium for the share card only.** The Dockerfile installs it with the Playwright driver that
  ships with `Microsoft.Playwright`, into `/ms-playwright`, and installs only the headless shell, not the full
  browser. It makes the runtime image much larger: about 0.7 GB without it, and roughly 1.7 GB with it.
- Render URLs carry a short-lived signed token in the URL fragment, never in a query string. Pages send it as the
  `X-Render-Token` header. A token reads only the one deck it names, for one purpose: a preview token lasts 10
  minutes, and a card token 60 seconds. A draft token names a template version instead of a deck, lasts 60 minutes,
  and opens only that version's fonts, logos and art.

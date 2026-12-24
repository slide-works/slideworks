# Slide previews and share cards

- **A deck preview comes with pictures.** `preview_deck` returns a picture of each slide, drawn by the server, one render
  URL template (with `{slide}` in it), the player URL, the share card URL, the findings for those slides and
  instructions. When every slide has a picture, the agent looks at those and needs no browser. For a slide without one
  (the server's renderer is unavailable or stopped part way), the instructions have the agent screenshot its URL at
  1920×1080 in its own headless Chromium: one browser for all of them, a Chrome, Edge or Chromium already on the computer
  first, and a download of Playwright 1.62.0's headless shell only when there is none. `check_deck` returns the same
  findings without the pictures. What each finding means and how to fix it: [`agent-checks.md`](agent-checks.md).
- **A page is previewed on the agent's computer.** The page editor's **Preview** button gives a message to paste into
  your agent ([playbooks.md](playbooks.md#previewing-a-page)). `try_page` takes a page, unsaved text or both, and a template, and
  returns the steps, the address of the draft page (`/render/draft`) and a `preview.mjs` script. It makes no deck and
  stores nothing. The agent writes `slides.json` and its image files into `slideworks-previews/<short-name>/`, and the
  script opens the draft page, gives it those files, screenshots each slide and writes `index.html`. The draft page
  sends the slides to `POST /api/render/draft` to be checked and dressed in the template; image files are never sent,
  only their names. Nothing about the call is written to the database, the blob store or a log. The script uses a
  Chrome, Edge or Chromium already on the computer and downloads the headless shell only when there is none.
- **A picture is drawn on the agent's computer.** `image_guide` with a `kind` returns the kind's guide and a `draw.mjs` script
  (with `deck` or `template`, in that look). The script opens the picture page (`/render/picture`) in a browser on the
  agent's computer, gives it the agent's JSON file (with the look added) and the image files it names through two file
  inputs, waits until it has drawn, and saves the PNG beside the JSON file. The page opens the render session with a draft
  token, which lasts 60 minutes and reads only that template version's fonts. It makes no other request: the data and
  the images are not sent to the server. Only the finished PNG leaves the computer, when the agent uploads it with
  `upload_images`. Nothing about the call is stored or logged.
- **The share card is rendered by the server.** `GET /api/cards/{id}.png` is anonymous and returns a 1200×630 PNG for
  link previews. Only a deck shared by link gets its own card, with its title. A private deck, a named-viewer deck or an
  unknown id gets the generic card and never starts a deck render. If the renderer is unavailable or times out, the
  route answers 503 with `Retry-After`. If a deck's card fails to render (for example a broken logo), the route serves
  the generic card. `GET /d/{id}/{slug}` serves the player with Open Graph tags that point at the card.
- **The image carries Chromium for server-drawn pictures** (share cards, deck previews and checks). The Dockerfile installs it with the Playwright driver that
  ships with `Microsoft.Playwright`, into `/ms-playwright`, and installs only the headless shell, not the full
  browser. It makes the runtime image much larger: about 0.7 GB without it, and roughly 1.7 GB with it.
- Render URLs carry a short-lived signed token in the URL fragment, never in a query string. Pages send it as the
  `X-Render-Token` header. A token reads only the one deck it names, for one purpose: a preview token lasts 10
  minutes, and a card token 60 seconds. A draft token names a template version instead of a deck, lasts 60 minutes,
  and opens only that version's fonts, logos and art.

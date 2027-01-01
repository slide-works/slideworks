<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/brand/logo/lockup-dark.svg">
    <img src="design/brand/logo/lockup-light.svg" alt="SlideWorks" height="72">
  </picture>
</p>

<p align="center">
  <a href="https://slideworks.app">Website</a> ·
  <a href="https://docs.slideworks.app">Docs</a> ·
  <a href="https://docs.slideworks.app/start/quickstart/">Run your own server</a>
</p>

## What is this?

SlideWorks is a web app for slide decks that your AI agent builds and the whole room can join from their phones.

https://github.com/user-attachments/assets/734d7cf1-d778-493d-a434-f69ccbf6f6e2

[Watch it on YouTube](https://youtu.be/rzPm8daG6kY)

You ask an agent such as Claude Code or Cursor for a deck, and it builds one over MCP from ready-made slides: titles, charts, tables, timelines, polls, rankings and more. The deck opens from a link. You present it in the browser, with notes and a timer in a second window or on your phone.

Guests scan a QR code or type a six-digit code, with no app and no account. They can:

- follow the slides on their own phone
- answer polls, rate statements, rank items, share out 100 points, place ideas on a 2×2 grid, guess a number, pin a spot on a picture, add to word clouds and answer in their own words
- play a timed quiz under a name, with a leaderboard and winners
- ask questions, upvote other people's and send reactions
- read translated slides, and live subtitles of what you say, in their own language

SlideWorks is open source under the [MIT licence](LICENSE), and anyone can run it on their own infrastructure.

## Links

- [slideworks.app](https://slideworks.app) is the landing page, with a live sample deck.
- [docs.slideworks.app](https://docs.slideworks.app) is the user and admin guide.
- [Issues](https://github.com/slide-works/slideworks/issues) is the place for bugs and ideas.

To run your own server, follow the [quickstart](https://docs.slideworks.app/start/quickstart/). [docs/self-hosting.md](docs/self-hosting.md) lists every setting and covers connecting an agent. A server can back itself up on a schedule, to S3 or a folder: [docs/backups.md](docs/backups.md).

## Run it locally

You need .NET SDK 10.0.405 or a later 10.0.4xx (`global.json` asks for it), Node.js 22 and pnpm.

Start the server in one terminal. The two variables give you an account to sign in with, so you don't need to set up Google sign-in:

```bash
export SLIDEWORKS_TEST_USER_EMAIL=dev@example.com
export SLIDEWORKS_TEST_USER_PASSWORD=slideworks-dev
dotnet run --project src/SlideWorks.WebApi
```

Start the web app in another:

```bash
cd src
pnpm install --frozen-lockfile
pnpm --dir SlideWorks.Client run dev
```

Open http://localhost:3000 and sign in with that email and password. The web app reloads as you edit it. Restart the server to pick up changes to the C# code.

To let a local agent build decks, connect it to the same address:

```bash
claude mcp add --transport http slideworks http://localhost:3000/mcp
```

That account is never an admin. To work on the admin pages, create a Google OAuth client with the redirect URI `http://localhost:3000/signin-google`, then set `SLIDEWORKS_GOOGLE_CLIENT_ID`, `SLIDEWORKS_GOOGLE_CLIENT_SECRET` and `SLIDEWORKS_ADMIN_EMAIL` (your Google email) before you start the server.

[docs/self-hosting.md](docs/self-hosting.md#development) has more on development, including running the phone app against your machine.

## Work on it

Create a branch, make your change and open a pull request to `main`. Run the tests for the part you changed first:

```bash
dotnet test src/SlideWorks.WebApi.Tests --filter "FullyQualifiedName~Polls"    # server, one area
pnpm --dir src/SlideWorks.Client test                                          # web app; CI also runs lint, format:check and build
pnpm --dir src/SlideWorks.Core.Client run check                                # the code the web and phone apps share
```

[AGENTS.md](AGENTS.md) has the project layout and the coding rules, for people as well as coding agents. The [docs](docs) folder explains how each feature works, and [design](design) holds the design system, the [brand kit](design/brand/README.md) and mock-ups of older features.

### Tests that need extra setup

The server tests use SQLite unless you ask for something else. These need a little more:

| Tests | What to set up |
|---|---|
| PostgreSQL | Start Docker and set `SLIDEWORKS_TEST_DB=postgres`. To use a server you already run, also set `SLIDEWORKS_TEST_POSTGRES` to its Npgsql connection string |
| Live updates across several servers | The same, plus `SLIDEWORKS_TEST_REDIS=on` |
| The whole app in a browser | Build the web app and install Chromium, as in [docs/browser-tests.md](docs/browser-tests.md#acceptance-tests) |

[docs/testing.md](docs/testing.md) has the rest of the options.

### Component tests and screenshots

`pnpm --dir src/SlideWorks.Client run test-ct` runs the web app's Playwright component tests. The screenshot checks will probably fail on your machine even when nothing changed, because your fonts differ from the ones in CI's container. If you change how a component looks, redraw its screenshots in that container (it needs Docker):

```bash
tools/agent/ct-redraw src/slides/SlideFrame.spec.tsx
```

List each new or changed picture in the pull request under "Screenshot changes", with what changed and why.

## Thanks

The projects that inspired SlideWorks are listed in [THANKS.md](THANKS.md).

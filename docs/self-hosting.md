# Self-hosting SlideWorks

This guide takes a fresh server from `docker compose up` to an agent building a deck. SlideWorks is one container: the ASP.NET Core server, the React SPA it serves, a SQLite database and the image files, all on one data volume.

## What you need

- A host with Docker and Docker Compose.
- A public URL for SlideWorks, such as `https://slides.example.com`, with a TLS proxy in front of the container (Caddy, nginx, Traefik or a cloud load balancer). For a quick trial on one machine, `http://localhost:8080` works without a proxy.
- A Google Cloud project, to create an OAuth client for "Sign in with Google". People sign in with Google only.

## Configuration

Every setting is an environment variable with the `SLIDEWORKS_` prefix, except `RenderTokens__Key` and the `Translation__*` keys (see [Translation models](#translation-models)).

| Variable | Required | What it does |
|---|---|---|
| `SLIDEWORKS_PUBLIC_URL` | Yes, outside Development | The URL people and agents reach SlideWorks at, such as `https://slides.example.com`. It's the app's only source for its own scheme and host: deck links, the OAuth and MCP metadata, the sign-in callback, the `Secure` flag on the session cookie, and the cross-site write guard all use it. The server refuses to start without it outside Development, and refuses a value that isn't an absolute `http` or `https` URL. Serve SlideWorks at the root of its host, because a path in this URL isn't used as a base path. |
| `SLIDEWORKS_MCP_URL` | No | The address the decks library's **Connect an agent** banner copies, when that address is not `<SLIDEWORKS_PUBLIC_URL>/mcp`. An absolute `http` or `https` URL. A path is allowed, so a gateway such as `https://gateway.example/slideworks/mcp` works. No user info, query or fragment, and a trailing slash is dropped. Unset, the banner copies `<SLIDEWORKS_PUBLIC_URL>/mcp`. This does not move the MCP endpoint or the OAuth resource: both stay at `<SLIDEWORKS_PUBLIC_URL>/mcp`. A bad value stops the server from starting. |
| `SLIDEWORKS_JOIN_URL` | No | A short domain for the join links an audience scans or types, such as `https://slideworks.live`. It must be an absolute `http` or `https` origin with no path, query or fragment, and the server refuses to start with anything else. Join links, the QR code and the address a join slide prints come from it, never from a request's `Host` header. Unset, join links are `<SLIDEWORKS_PUBLIC_URL>/j/<code>`, and slides print `<public host>/join`, the page where a guest types the code. |
| `SLIDEWORKS_GOOGLE_CLIENT_ID` | For sign-in | The Google OAuth client's ID. |
| `SLIDEWORKS_GOOGLE_CLIENT_SECRET` | For sign-in | The Google OAuth client's secret. Sign-in is on only when both Google values are set. With neither set, the server still runs, `/signin` says sign-in isn't set up, and `/signin/google` answers 503. With only one set, the server logs a warning and sign-in stays off. |
| `SLIDEWORKS_ADMIN_EMAIL` | Recommended | The Google email of the first admin. When that person signs in and no admin exists yet, they become an approved admin. It's honoured only while no admin exists, so it's harmless to leave it set. If it's unset and there is no admin, the server logs a warning at startup, because nobody can approve sign-ups. |
| `SLIDEWORKS_TEST_USER_EMAIL` | No | The email of an app-store review account: one person who signs in on the web sign-in page with an email and password instead of Google, so App Store and Google Play reviewers can sign in (the phone app signs in through that page). Only this email can use a password; everyone else signs in with Google. With both test-user values set, the server makes this person at startup if they don't exist (approved, never admin, named "App Review") and approves them if they are pending. An admin can revoke them on `/admin/users` like anyone else, which stops their password sign-in. Intended for store review only: leave both test-user values unset otherwise. |
| `SLIDEWORKS_TEST_USER_PASSWORD` | No | The review account's password. Password sign-in is on only when both test-user values are set, and the sign-in page then shows a "Sign in with email" link under the Google button; with only one set, the server logs a warning naming the other and password sign-in stays off. Nothing about the password is stored, so changing the value and restarting changes it. Treat both values as secrets and never commit them. Each client IP gets 10 attempts a minute, and a password never opens an admin session. |
| `SLIDEWORKS_DB_PATH` | No | The SQLite file. Default `/data/slide-works.db`. The session-cookie keys are kept in `slide-works-keys/` next to it, so a restart or a new image doesn't sign everyone out. Used only while `SLIDEWORKS_DB_CONNECTION` is unset. |
| `SLIDEWORKS_DB_CONNECTION` | No | An Npgsql connection string, such as `Host=db;Database=slideworks;Username=slideworks;Password=...`. Unset (the default) means SQLite. Set means Postgres, and the session-cookie keys live in that database. See [Running more than one instance](#running-more-than-one-instance). |
| `SLIDEWORKS_DB_MIGRATE` | No | Default `true`: the instance migrates the database at startup. `false` skips that, for when migrations run elsewhere. |
| `SLIDEWORKS_REDIS_CONNECTION` | No | A StackExchange.Redis connection string, such as `redis:6379,password=...,channelPrefix=slideworks`. Unset (the default) keeps live-talk state in the process. Set turns on shared live state and the SignalR backplane, so you can run more than one instance. It needs `SLIDEWORKS_DB_CONNECTION` and one of the two blob settings below. |
| `SLIDEWORKS_BLOB_S3_CONNECTION` | No | Keeps uploaded files in an S3 bucket. Format and example under [Blob stores](#blob-stores). |
| `SLIDEWORKS_BLOB_DB_CONNECTION` | No | An Npgsql connection string for a Postgres database that keeps uploaded files in a table it creates. Can be the app database. |
| `SLIDEWORKS_DATA_PATH` | No | The data folder for uploaded files. Default `/data`. Used only while neither blob setting is set. Deck images are stored under `images/<deck id>/` and uploaded templates' files under `templates/<template id>/` (see [Uploaded templates](#uploaded-templates)) Profile photos are stored under `avatars/<user id>/`, the files on pages under `page-files/` (see [playbooks.md](playbooks.md#files-on-a-page)), and the files kept with a deck under `deck-files/<deck id>/`. |
| `SLIDEWORKS_BACKUP_TEMP` | No | Where a [built-in backup](backups.md) and a restore build their temporary files. The folder must exist. Default: the system temp folder (`/tmp` in the container). |
| `SLIDEWORKS_BACKUP_PG_DUMP` | No | The `pg_dump` a backup of a Postgres database runs. Default: the one on `PATH`, which the image provides. |
| `Findings__Enabled` | No | `false` turns [usage counts](#usage-counts) off, whatever an admin chooses. Default: on. |
| `Findings__Collector` | No | Where [usage counts](#usage-counts) are sent. Default: `https://shiplean.app/v1/findings`. |
| `SLIDEWORKS_SMTP_HOST` | For share emails | The SMTP server that sends the email a person gets when a deck is shared with them. Any SMTP server works. With no host set, no emails are sent: sharing still works and the person finds the deck under "Shared with you". See [Share email](#share-email). |
| `SLIDEWORKS_SMTP_PORT` | No | The SMTP port, with STARTTLS. Default `587`. |
| `SLIDEWORKS_SMTP_USERNAME` | No | The SMTP username, when the server needs one. |
| `SLIDEWORKS_SMTP_PASSWORD` | No | The SMTP password. `src/docker-compose.yml` fills it from `RESEND_KEY` when it isn't set. |
| `SLIDEWORKS_MAIL_FROM` | For share emails | The From of share emails, such as `SlideWorks <share@mail.example.com>`, on a domain your SMTP server may send from. |
| `SLIDEWORKS_SHARE_NEW_PER_HOUR` | No | How many distinct new people one person may add to their decks in an hour. Default `10`. Each email counts once per window, however many decks it is added to; changing a person's level or removing them doesn't count. |
| `SLIDEWORKS_SHARE_NEW_PER_DAY` | No | The same limit over 24 hours. Default `30`. |
| `SLIDEWORKS_SHARE_EMAILS_PER_RECIPIENT_PER_DAY` | No | How many share emails one address may get in 24 hours, from everyone together. Default `3`. |
| `SLIDEWORKS_DIRECTORY_PORT` | No | Turns on the [team directory](#teams-from-your-own-directory): a second port, on the container's loopback address only, that the team sync talks to. Unset (the default) means off. Never publish it. |
| `SLIDEWORKS_DIRECTORY_NAME` | No | What people see the team directory called, up to 40 characters. Default `Team directory`. |
| `SLIDEWORKS_DIRECTORY_SYNC_COMMAND` | No | A shell command that fetches your teams and pipes them into `slideworks-directory-sync`. Needs `SLIDEWORKS_DIRECTORY_PORT`. |
| `SLIDEWORKS_DIRECTORY_SYNC_SCHEDULE` | No | When that command runs, as times of day in UTC separated by commas. Default `06:00,18:00`. |
| `SLIDEWORKS_DIRECTORY_SYNC_TIMEOUT_MINUTES` | No | How long one sync may take, 1 to 120. Default `10`. |
| `SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT` | No | The largest share of its teams one sync may delete, 0 to 100. Default `20`. |
| `SLIDEWORKS_SEQ_URL` | No | Also send logs to this Seq server. Without it, logs go to the console only (`docker logs`). |
| `SLIDEWORKS_SEQ_API_KEY` | No | The Seq API key, when your Seq server needs one. |
| `SLIDEWORKS_TRUSTED_PROXIES` | Behind a proxy | The proxy addresses whose `X-Forwarded-For` header SlideWorks trusts for the client IP, as a comma-separated list of CIDRs such as `172.18.0.0/16, fd00::/8`. A single address, such as `10.0.0.5`, means just that address. Unset by default, which trusts no proxy. The server refuses to start if an entry isn't a CIDR or an address. See [Behind a TLS proxy](#behind-a-tls-proxy). |
| `SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER` | For proxy sign-in | The HTTP header the proxy adds with a signed identity token (recommended). When set, also set `SLIDEWORKS_AUTH_PROXY_TOKEN_ISSUER`. Proxy sign-in is on when this or `SLIDEWORKS_AUTH_PROXY_EMAIL_HEADER` is set, not both. See [Identity-aware proxies](#identity-aware-proxies). |
| `SLIDEWORKS_AUTH_PROXY_TOKEN_ISSUER` | For token-mode proxy sign-in | Required when `SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER` is set. The token issuer, as an absolute `https` URL, or `http` to `127.0.0.1`, `[::1]` or `localhost` only. Keys come from the issuer's discovery document, or from `SLIDEWORKS_AUTH_PROXY_TOKEN_JWKS_URL` when set. |
| `SLIDEWORKS_AUTH_PROXY_TOKEN_JWKS_URL` | No | Optional override for where to fetch signing keys in token mode. Same URL rules as the issuer. |
| `SLIDEWORKS_AUTH_PROXY_TOKEN_AUDIENCE` | No | When set, token mode checks the JWT `aud` claim against this value. |
| `SLIDEWORKS_AUTH_PROXY_EMAIL_CLAIM` | No | Claim name for the person's email in token mode. Default `email`. |
| `SLIDEWORKS_AUTH_PROXY_NAME_CLAIM` | No | Claim name for the person's display name in token mode. Default `name`. |
| `SLIDEWORKS_AUTH_PROXY_EMAIL_HEADER` | For proxy sign-in | Plain-header mode: the header the proxy adds with the person's email. Do not set together with `SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER`. The server trusts the header only when the connection's peer is loopback or inside `SLIDEWORKS_TRUSTED_PROXIES`. |
| `SLIDEWORKS_AUTH_PROXY_NAME_HEADER` | No | In plain-header mode, an optional header with the person's display name. |
| `SLIDEWORKS_AUTH_PROXY_SIGN_OUT_URL` | No | Where the **Sign out** link in the header sends the browser after the cookie is cleared: a single path such as `/signout`, or an absolute `http` or `https` URL. Ignored when proxy sign-in is off. |
| `SLIDEWORKS_IDENTITY_PROXY` | No | `true` only when the proxy in front is not one SlideWorks reads (`SLIDEWORKS_AUTH_PROXY_*` unset): the phone app cannot mint codes (400 `identity_proxy`). When proxy sign-in is configured, leave this off so the confirm page and the app still work. Default off. See [Identity-aware proxies](#identity-aware-proxies). |
| `SLIDEWORKS_MCP_GATEWAY_EMAIL_HEADER` | No | When set, the named header names the person on MCP requests that the proxy has already authenticated. The check uses the request target SlideWorks receives on the wire (origin-form path only, such as `/mcp` or `/mcp?…`, not an absolute URL); compare against `/mcp` ordinally after stripping the query (case-sensitive, before decoding). Whatever proxy sits in front must forward that path unchanged and must strip any client-supplied copy of the identity header before SlideWorks sees the request. The proxy writes the header; clients must not reach `/mcp` without the proxy. Unset, `/mcp` accepts only an agent bearer. |
| `SLIDEWORKS_APPLE_APP_ID` | No | The iOS app id, `<Team ID>.<bundle id>`, such as `ABCDE12345.app.slideworks.mobile`. When set, `/.well-known/apple-app-site-association` serves it, claiming `/j/*` on the public host, and `/j/*` plus six-character paths on the join host, so a join link opens the app. Unset, that file answers 404 and join links open the browser. See [Phone app links](#phone-app-links). |
| `SLIDEWORKS_ANDROID_CERT_SHA256` | No | A comma-separated list of colon-hex SHA-256 fingerprints of the Android app's **Play app-signing** certificate (not the upload key). When set, `/.well-known/assetlinks.json` serves them for package `app.slideworks.mobile`. Unset, that file answers 404. See [Phone app links](#phone-app-links). |
| `RenderTokens__Key` | Yes, outside Development | Signs the short-lived tokens the share-card browser and agents' slide previews use. A random secret of at least 32 characters, such as `openssl rand -base64 32`. The server refuses to start without it outside Development. It's the one setting without the `SLIDEWORKS_` prefix; `docker-compose.yml` fills it from `SLIDEWORKS_RENDER_TOKEN_KEY`. Changing it only expires preview links already handed out. With more than one instance, every instance needs the same value. |
| `SLIDEWORKS_SERVER_PREVIEWS` | No | Set to `true` to draw slide previews and pictures on the server, so agents need no browser. Unset (the default) or `false`, agents draw pages and pictures on their own computers. It needs `SLIDEWORKS_DB_CONNECTION`. See [Server previews](#server-previews). |
| `SLIDEWORKS_RENDER_URL` | No | The origin the share-card browser inside the container opens. Unset means the app's own loopback address. Set it only when the app can't reach itself that way. |
| `SLIDEWORKS_RENDER_TIMEOUT` | No | How long one share-card render may take, as a TimeSpan. Default `00:00:20`. |
| `Translation__DefaultModel`, `Translation__Models__<n>__*` | No | Which translation models exist and where they run. Unset, no model exists and nothing is translated. They are the second setting without the `SLIDEWORKS_` prefix. See [Translation models](#translation-models). |
| `Translation__OpenRouter__ApiKey` | No | The one OpenRouter key every OpenRouter translation model is billed to. `docker-compose.yml` fills it from `SLIDEWORKS_OPENROUTER_API_KEY`. Unset, the add button on `/admin/translations` explains itself and saved OpenRouter models show as down. A secret: never log it or commit it. See [OpenRouter models](#openrouter-models). |
| `SLIDEWORKS_OTLP_ENDPOINT` | No | The full URL to export translation metrics to over OTLP (http/protobuf), such as `http://victoriametrics:8428/opentelemetry/v1/metrics`. Unset, nothing is exported. See [Translation models](#translation-models). |

The image listens on port 8080 over plain HTTP and runs as a non-root user. `GET /health` is anonymous and reports the commit the image was built from.

## 1. Create the Google OAuth client

1. In the Google Cloud console, open **APIs & Services → Credentials** and create an **OAuth client ID** of type **Web application**.
2. Under **Authorised redirect URIs**, add `<SLIDEWORKS_PUBLIC_URL>/signin-google`, such as `https://slides.example.com/signin-google`. For a local trial, add `http://localhost:8080/signin-google`. For the dev loop, add `http://localhost:3000/signin-google`.
3. Set up the OAuth consent screen. SlideWorks asks only for the person's email, name and picture.
4. Keep the client ID and secret for the next step.

## 2. Choose the first admin

New people who sign in are **pending**: they wait on `/pending` until an admin approves them on `/admin/users`. An admin can also reject a person, revoke their access, or make them an admin.

Set `SLIDEWORKS_ADMIN_EMAIL` to your own Google email. The first time you sign in with it, you become the approved admin, and from then on the setting does nothing. Rejected people get no session, and the sign-in page tells them an admin hasn't approved the account.

## 3. Start the container

From a clone of the repo:

```bash
cd src
cat > .env <<'EOF'
SLIDEWORKS_PUBLIC_URL=https://slides.example.com
SLIDEWORKS_GOOGLE_CLIENT_ID=<client id>
SLIDEWORKS_GOOGLE_CLIENT_SECRET=<client secret>
SLIDEWORKS_ADMIN_EMAIL=you@example.com
SLIDEWORKS_RENDER_TOKEN_KEY=<random secret, openssl rand -base64 32>
EOF
docker compose up -d --build
curl -fsS http://localhost:8080/health
```

`docker-compose.yml` builds the image from `src/Dockerfile`. To run a published image instead, replace `build: .` with `image: ghcr.io/<owner>/<repo>:latest`. CI pushes `:latest` and `:<commit sha>` on every push to `main`.

Keep `.env` out of version control, because it holds the client secret and the render token key.

Migrations run on startup, so a new image upgrades the database itself. With `SLIDEWORKS_DB_MIGRATE=false`, run the new migrations yourself when you upgrade.

One upgrade also changes stored data: it turns **Accent bar across the top** on, once, in every uploaded template, because until then the setting did nothing and every slide had the bar ([details](templates.md#versions)). An owner who doesn't want the bar unticks it and publishes again. With `SLIDEWORKS_DB_MIGRATE=false`, this happens only when you run that migration (`Sw1830TopBarOn`).

### Storage

- The database, the cookie keys, the images, the profile photos, the uploaded templates' files, the files on pages and the files kept with decks all live on the `/data` volume. The best way to back them up is the built-in one: set it up on the admin **Backups** page, as [backups.md](backups.md) describes. It runs on a schedule, encrypts each backup, can send it to S3 or another disk, and works on Postgres too.
- To copy a SQLite install by hand instead, back `/data` up as a unit. The runtime image has no `sqlite3`, so take a consistent copy while the app runs from a throwaway container that mounts the volume and a host folder. Compose prefixes the volume name with the project name, which is the folder name, so from `src/` the volume is `src_slide-works-data` (`docker volume ls` shows it). From `src/`:

  ```bash
  mkdir -p backup
  docker run --rm -v src_slide-works-data:/data -v "$PWD/backup":/backup alpine sh -c \
    "apk add --no-cache sqlite >/dev/null && sqlite3 /data/slide-works.db '.backup /backup/slide-works.db' && cp -r /data/slide-works-keys /backup/ && for d in images templates avatars page-files deck-files; do if [ -d /data/$d ]; then cp -r /data/$d /backup/; fi; done"
  ```

  That writes `backup/slide-works.db` plus copies of the cookie keys, any images, profile photos, template files, page files and deck files, owned by root. `.backup` is safe while SlideWorks is writing; copying the `.db` file directly is not.
- Keep `/data` on a local disk, such as a named Docker volume. Never bind-mount it onto a network share (NFS, SMB or 9p), because SQLite's locking corrupts the file there.
- With SQLite, SlideWorks is a single instance: its live updates and rate limits are held in memory, so don't run two instances against one volume. To run more than one, see [Running more than one instance](#running-more-than-one-instance).

### Usage counts

SlideWorks tells its makers which features people use. This is on from the first start. Every admin sees a notice about it until one of them answers, and can turn it off on **Admin › Usage counts**. To keep it off from the first start, set `Findings__Enabled=false`.

The counts go from two places to `Findings__Collector`: the browser of a person who is signed in, and the server when an agent calls a tool.

| From | Sent |
|---|---|
| The browser | That a deck was created (`deck.created`), shared (`deck.shared`, with `named` or `link`) or exported (`deck.exported`, with `pdf`), or that a talk (`talk.started`) or a quick poll (`quick_poll.started`) was started. The browser adds what it adds to any request: the server's address, the browser's version and language, and the IP address. |
| The server | The name of the tool, whether it worked, how long it took, the server's address, and what the agent's app says it is: its name and version, and its `User-Agent` and `originator` headers. |
| Both | The time, and the person's id in SlideWorks, a random code. The collector keeps only a hash of it. |

Names, email addresses, titles, slides, notes, questions, votes, a tool's arguments and its answer are never sent. Guests and the phone app aren't counted.

Nothing waits for the collector. If it can't be reached, those counts are lost and SlideWorks works as before. A server that can't reach the internet needs no setting.

### Blob stores

Uploaded files (deck images, template files, profile photos, files on pages and files kept with a deck) go to one blob store. Keys are the same relative paths in all three (`images/<deck id>/<image id>`, `templates/<template id>/<asset id>`, `avatars/...`, `page-files/...`, `deck-files/<deck id>/...`). The first setting that is set wins:

| Order | Setting | Store |
|---|---|---|
| 1 | `SLIDEWORKS_BLOB_S3_CONNECTION` | An S3 bucket |
| 2 | `SLIDEWORKS_BLOB_DB_CONNECTION` | A Postgres table, `slideworks_blob`, created at startup with `CREATE TABLE IF NOT EXISTS` |
| 3 | Neither | Files under `SLIDEWORKS_DATA_PATH` (default `/data`) |

Startup logs the pick, without secrets, as `Blob store: <kind> (<description>)`. If both connection settings are set, S3 wins, and startup logs a warning that `SLIDEWORKS_BLOB_DB_CONNECTION` is ignored.

The S3 string is `;`-separated `key=value` pairs:

| Key | Needed | Meaning |
|---|---|---|
| `bucket` | Yes | The bucket. It must already exist |
| `region` | `region` or `serviceUrl` | The AWS region, such as `eu-west-1` |
| `serviceUrl` | `region` or `serviceUrl` | An `http` or `https` URL, for an S3-compatible store |
| `accessKey`, `secretKey` | Both or neither | Static credentials. Leave both out to use the AWS default credential chain (role, environment, profile) |
| `anonymous` | No | `true` sends each request unsigned. A store that identifies the caller itself (Agoda Storefront) needs this. It cannot be combined with `accessKey` |
| `forcePathStyle` | No | `true` or `false`. Most S3-compatible stores need `true` |
| `prefix` | No | Put in front of every key as given |

An unknown key, a missing bucket or a half pair of keys stops startup with a message naming the problem. The secret key is never printed.

```bash
# AWS, default credentials
SLIDEWORKS_BLOB_S3_CONNECTION='bucket=slideworks-files;region=eu-west-1;prefix=prod/'

# An S3-compatible store (RustFS, MinIO, R2)
SLIDEWORKS_BLOB_S3_CONNECTION='bucket=slideworks;serviceUrl=http://rustfs:9000;accessKey=minio;secretKey=change-me;forcePathStyle=true'

# Unsigned, for a store that identifies the caller (Agoda Storefront)
SLIDEWORKS_BLOB_S3_CONNECTION='bucket=slideworks;serviceUrl=http://s3.example;forcePathStyle=true;anonymous=true'
```

The Postgres blob store may use the app database or another one. Its user needs rights to create the table. It is created at startup even when `SLIDEWORKS_DB_MIGRATE=false`, because it is not an EF migration.

### Files kept with a deck

People who can edit a deck, and their agents, can keep files with it, such as handouts, worksheets and sources. A file can be up to 50 MB (50 x 1024 x 1024 bytes), and a deck can have 20. People who can only view the deck don't see them. The bytes go to the [blob store](#blob-stores) under `deck-files/<deck id>/`, and the database holds each file's name, note and versions. Back up both together. [Built-in backups](backups.md) copy the files from the data folder or the Postgres table, but not from an S3 bucket, which needs its own versioning or replication.

Versions are never removed. Replacing a file adds a version and keeps the earlier ones. Removing a file keeps all of them too, but the only way to put a removed file back is Undo in the Files window, which goes when that window closes. No later screen and no agent tool restores a file. There is no limit on the number of versions, so disk use only grows: a 50 MB file that has been replaced 20 times takes just over 1 GB. The 20-file limit doesn't count removed files or earlier versions. Watch the size of the store.

An upload needs temporary disk, which depends on the blob store:

| Store | Where the upload is written while it arrives |
|---|---|
| Data folder | A temporary file next to its final place under `SLIDEWORKS_DATA_PATH`. The system temp folder isn't used |
| Postgres table | A file in the system temp folder (`/tmp` in the container), deleted after it is written to the table |
| S3 | A file in the system temp folder (`/tmp` in the container), deleted after it is sent to the bucket |

Allow up to 50 MB there for each upload that runs at the same time.

### Running more than one instance

One instance needs nothing here: SQLite and a `/data` volume work as before. To run two or more instances behind one load balancer, set all of these together:

| Setting | Why |
|---|---|
| `SLIDEWORKS_DB_CONNECTION` | Instances cannot share a SQLite file |
| `SLIDEWORKS_REDIS_CONNECTION` | Live-talk state and the SignalR backplane |
| `SLIDEWORKS_BLOB_S3_CONNECTION` or `SLIDEWORKS_BLOB_DB_CONNECTION` | Instances cannot share a local folder |
| `RenderTokens__Key` | The same value on every instance |
| `SLIDEWORKS_PUBLIC_URL` and the other settings | The same on every instance |

The allowed combinations are SQLite alone, Postgres alone (one instance), and Postgres with Redis and a shared blob store (two or more). A blob setting without Redis is fine. Redis alone is refused.

**Refusals.** An instance that finds a bad combination logs one of these lines, exits with a non-zero code and writes nothing:

- `SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_DB_CONNECTION: instances cannot share a SQLite file.`
- `Redis at SLIDEWORKS_REDIS_CONNECTION did not answer at startup.`
- `SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_BLOB_S3_CONNECTION or SLIDEWORKS_BLOB_DB_CONNECTION: instances cannot share a local folder.`

Start Redis before the instances. The checks run in this order: Redis without Postgres, Redis reachable, server previews, blob store, then migrations.

**Postgres.**

- The database user needs only the rights to create tables.
- Every instance migrates at startup. Npgsql takes a lock on the `__EFMigrationsHistory` table, so instances that start together run each migration once and the others wait.
- To run migrations elsewhere, set `SLIDEWORKS_DB_MIGRATE=false`. The blob table is still created at startup.
- The session-cookie keys (ASP.NET Core data-protection keys) live in the database, in `DataProtectionKeys`, so every instance reads the same keys and a restart signs nobody out. In SQLite mode they stay in `slide-works-keys/` next to the database file.
- Moving data from an existing SQLite install into Postgres is not covered. A Postgres install starts empty.

**Redis.**

- It holds the state of live talks: presenting, the audience feed and roster, polls, questions, reactions and captions. Every key and channel starts with the channel prefix, `slideworks` unless you set `channelPrefix` in the connection string. Live state is under `<prefix>:live:`.
- The SignalR backplane uses its own Redis connection, with the channel prefix `<prefix>:signalr`.
- Use a different `channelPrefix` for each SlideWorks that shares a Redis.
- If Redis is down at startup, the instance refuses to start (see above), so an orchestrator restarts it.
- If Redis goes down while running, each instance reconnects in the background and logs warnings. Live calls (presenting, joining, polls, questions, reactions, captions) fail after the 5 second timeout, or at once when the connection is failed, with `live_unavailable`: a hub error on the hub, `503 {"error":"live_unavailable"}` over HTTP. Editing decks, images, sign-in and other Postgres-backed work keeps working. Each instance keeps serving its own connections.

**Load balancer.**

- Clients try WebSockets first and skip the negotiate request, so a WebSocket connection needs no sticky sessions. The backplane carries messages between instances.
- Server-Sent Events and long polling are the fallbacks for networks that block WebSockets. They need all of a client's requests to reach the same instance, so turn on session affinity (a cookie or source-address stickiness) if you want them to work.
- See [Realtime through the proxy](#realtime-through-the-proxy) for the proxy settings.

**What stays per instance.** These are held in each instance's memory or disk, so the numbers below multiply by the instance count:

- Rate limits: a limit of N a minute is N on each instance.
- The share-card browser and the card and PDF render caches.
- The share-email queue and the translation model health check.
- Short caches, such as the deck corrections cache (30 second expiry).

**Accepted limits.**

- Reaction taps wait in Redis, shared by every instance, and each session's pending taps are written to the database every 5 seconds. A write drains the session's pending taps from all instances at once, then adds them to the database. If the instance doing the write stops after the drain and before the save, those taps are lost: up to 5 seconds of reaction taps for that one session, from all instances. An instance that stops at any other time loses nothing, because another instance's write or the session's end drains what is left.
- Rate limits are counted per instance, as above.

### Share email

Sharing a deck with a person by email address sends them one notification: who shared it, the deck's title, a link and an unsubscribe link. It goes through any SMTP server you set with `SLIDEWORKS_SMTP_HOST`, `SLIDEWORKS_SMTP_PORT` (587, STARTTLS), `SLIDEWORKS_SMTP_USERNAME`, `SLIDEWORKS_SMTP_PASSWORD` and `SLIDEWORKS_MAIL_FROM`. With no SMTP host, no emails are sent, and sharing still works.

Resend, as a worked example (any SMTP server works the same way):

```
SLIDEWORKS_SMTP_HOST=smtp.resend.com
SLIDEWORKS_SMTP_PORT=587
SLIDEWORKS_SMTP_USERNAME=resend
SLIDEWORKS_SMTP_PASSWORD=<your Resend API key>
SLIDEWORKS_MAIL_FROM=SlideWorks <share@mail.example.com>
```

`src/docker-compose.yml` also accepts the API key as `RESEND_KEY` when `SLIDEWORKS_SMTP_PASSWORD` is unset. The sender domain must be verified in your Resend account.

The email's unsubscribe link opens a page with one button; pressing it stops further share emails to that address. Sharing limits stop the email being used to spam: one person may add at most `SLIDEWORKS_SHARE_NEW_PER_HOUR` distinct new people an hour and `SLIDEWORKS_SHARE_NEW_PER_DAY` a day (each email counts once per window, however many decks it is added to), and one address gets at most `SLIDEWORKS_SHARE_EMAILS_PER_RECIPIENT_PER_DAY` share emails a day from everyone together.

### Server previews

One environment variable, read when the server starts. The Docker image already contains the Chromium it needs.

`SLIDEWORKS_SERVER_PREVIEWS`: Set to `true` to draw slide previews and pictures on the server, so agents need no browser. Slides, picture data and image files are sent to the server, and deleted when the preview expires. Drawing uses this server's CPU and memory. Unset, nothing changes: the server draws saved decks, and agents draw pages and pictures on their own computers. With several nodes, set the same value on each. They share the drawing through a PostgreSQL queue.

**What it needs.** The queue is a Postgres table, so set `SLIDEWORKS_DB_CONNECTION` too. A server with a bad value logs one of these lines, exits with a non-zero code and writes nothing:

- `SLIDEWORKS_SERVER_PREVIEWS must be true or false.`
- `SLIDEWORKS_SERVER_PREVIEWS needs SLIDEWORKS_DB_CONNECTION: the drawing queue is a Postgres table.`

In Development, set `SLIDEWORKS_PUBLIC_URL` as well (`appsettings.Development.json` already does). The generic share card shows the public host, and with previews on it is drawn from the queue, where there is no request to take the host from.

**How much it draws.** Each instance has one preview slot and one other slot, so it draws at most one of each at a time:

| Slot | What it draws |
|---|---|
| Preview | Page previews, pictures, `preview_deck` and `check_deck` |
| Other | Share cards, PDFs and font checks |

This also means share cards, PDFs and font checks use one slot instead of two. A queued drawing waits for its turn, and once 20 are waiting in the preview slot's queue, the next call is told the server is busy.

**What is sent, and for how long.** The agent sends the server the slides, including their speaker notes, the picture data for `image_guide`, and the image files they use.

- A page preview and its image files are kept for 24 hours, counted again from each new preview of that page. The next preview of a page replaces the one before.
- A picture that no deck has used is kept for 24 hours. The first deck that uses one gets its own copy, which stays with the deck. For another deck, draw it again.
- A queued drawing is removed once its answer is read, or 10 minutes after its deadline.

The server deletes what has expired at start and then every 15 minutes, both the database rows and the files. It does so on any Postgres server, also after you turn the setting off, so nothing is left behind. If the file store refuses to delete a file when a preview is replaced, that file can stay in storage; no page or address reaches it, and the log shows a count.

**Postgres connections.** Instances hear about new drawings through `LISTEN`, which needs a direct connection or a session pooler. Behind a transaction pooler drawing still works, but it can start up to a second later.

**CPU and memory.** For each instance that draws previews, leave 2 spare cores and about 550 MB for the browser. The 2 cores cover what the app, Chromium and the Node process that drives it added while one agent previewed 12 slides again and again: 1.7 to 1.9 cores on average, about 1.4 of them Chromium (2 at peak). They leave out Postgres: with it on the same machine, leave 3. The whole test machine, which also ran Postgres, the load tool and the previewing client, used 2.2 to 2.7 cores more than without previews. Chromium and Node held about 370 MB between drawings and up to about 520 MB while drawing, on top of the app's own memory; an instance that has drawn a share card already runs both. These figures come from one 16-core machine; [load.md](load.md#server-previews) has every run.

### Uploaded templates

People can upload templates: fonts, logos, title art, custom layouts and whole bundles. The files go to the configured
[blob store](#blob-stores), and the database holds each file's row.

- **Where they live.** The blob store is authoritative for template files, deck images, profile photos, files on pages and files kept with a deck. A template file's key is
  `templates/<template id>/<asset id>`: a file under `<SLIDEWORKS_DATA_PATH>/templates/` (default `/data`) in the data
  folder store, an object in the S3 bucket, or a row in the `slideworks_blob` table. The asset id is the first 32 hex
  characters of the file's SHA-256, so a file is named by its content and is never replaced. Files being uploaded wait in
  `templates/.uploads/` under the data folder of the instance that took the upload, as temporary local staging, until they
  pass their checks and are moved into the blob store. It is not a copy to back up. A file left there by a crash is never
  cleaned up and can be deleted while that instance is stopped.
- **Back them up with the database.** A deck draws with its template's files, so a database restored without them has
  decks whose fonts, logos and art are missing. Back up the store you use, and restore it with the database:
  - Data folder (single instance): the `templates`, `images`, `avatars`, `page-files` and `deck-files` folders. [Built-in
    backups](backups.md) and the command under [Storage](#storage) copy them with the database.
  - S3: the bucket, with its own versioning or replication. Built-in backups copy the database, not these files.
  - Postgres blob store: the `slideworks_blob` table. Built-in backups include it. A dump of the app database includes
    it only when the table is in that database.
- **The app never deletes a template's stored file.** A published version's files must stay for as long as a deck is pinned to that
  version, so the only files removed are the ones of an upload that failed. An archived template keeps its files.
  Each template's use is bounded by the limits below, but total disk use has no cap: monitor it.
- **Disk use per template.** One template stores at most 256 files and 240,000,000 bytes (about 229 MiB) over its whole
  life, counting every version. The server refuses an upload past either with `template_storage_full`. The limit of 50
  templates counts only templates that aren't archived, and an archived template keeps its files, so archiving frees a
  place but no disk and the total across templates is not bounded. The usual template uses a few megabytes.
- **Per file.** A font is at most 2 MB (2 x 1024 x 1024 bytes) and a logo or title art file at most 10 MB (10 x 1024 x
  1024 bytes). A custom layout's upload document is at most 800,000 bytes.
- **A bundle** (`POST /api/templates/import`) is a zip of at most 60 MB (60 x 1024 x 1024 bytes) that may not unpack to
  more than that, with at most 64 files. The server refuses a file over 64 KiB that unpacks to more than 100 times its packed size.
  The request body is limited to the same 60 MB, so the proxy's limit has to allow it.
- **Serving.** Files come from `/api/templates/{id}/assets/{assetId}` for people who may see the template, anyone who can view a deck on the template, and a guest of a live session on such a deck, with
  `X-Content-Type-Options: nosniff`, and for every file the policy `default-src 'none'; sandbox`, so an SVG opened as a
  page runs no script. A custom layout's stored file is never served.
- **Chromium for fonts.** Each uploaded font is measured once, in the same headless Chromium that draws the share card,
  so the slide text fits to its width. The image includes it. If Chromium can't start (a host that runs the app outside
  the image, or a missing system library), a font upload is refused with `renderer_unavailable`, and the person sees
  "This file can't be checked right now because the renderer is not available. Try again in a minute." A font is never
  accepted unmeasured. Nothing else about templates needs Chromium, and the share card fails the same way.

## Teams from your own directory

People can share with a team from your own directory. You add a script to the image that fetches your teams and pipes them into `slideworks-directory-sync`, and SlideWorks runs it on a schedule. It is off until you set `SLIDEWORKS_DIRECTORY_PORT`. Anyone who can run a process in the container can then change teams.

[directory-sync.md](directory-sync.md) has the settings, the JSON, a script to start from and what each message means.

## Behind a TLS proxy

Run SlideWorks behind a proxy that ends TLS and forwards plain HTTP to port 8080. The proxy needs to:

- Forward every path to the container, including `/mcp`, `/oauth/*`, `/.well-known/*`, `/signin-google` and `/hubs/deck`.
- Pass WebSocket upgrades on `/hubs/deck`, which carries live updates. See [Live audience join](#live-audience-join) for the transports and the Host header.
- Allow request bodies up to 60 MB (60 x 1024 x 1024 bytes). Template bundle import needs that much ([Uploaded templates](#uploaded-templates)), and [files kept with a deck](#files-kept-with-a-deck) need 50 MB. Some proxies allow less by default (nginx allows 1 MB). A proxy limit that is too low stops the upload, and the person sees it fail.

`SLIDEWORKS_PUBLIC_URL` is the source of truth for the app's scheme and host. SlideWorks never reads `X-Forwarded-Proto` or `X-Forwarded-Host` to decide its own address, and it reads the `Host` header only to choose between the two configured origins (the public URL and, when set, the join URL), so a forged header can't produce a link, OAuth metadata or sign-in callback for any other address. If the proxy serves `https://slides.example.com`, set exactly that, and the session cookie is `Secure` even though the container sees plain HTTP.

`SLIDEWORKS_TRUSTED_PROXIES` is the one exception, and it covers the client IP only. The IP is used only for the per-caller rate limits: 10 a minute on `/oauth/register`, 60 a minute shared by `/oauth/token` and `/oauth/revoke`, and the join-code guessing limit (see [Live audience join](#live-audience-join)). Behind a proxy, set it to the proxy's address, such as `172.18.0.0/16` for a proxy on the same Docker network. Otherwise every request arrives from the proxy, and every client shares one rate-limit budget.

When it's set:

- A request whose connection comes from an address inside one of the listed networks takes its client IP from the last entry of `X-Forwarded-For`, which is the one that proxy added. Only that one hop is read, so anything a client wrote earlier in the header is ignored. An IPv4 proxy that reaches a dual-stack socket as `::ffff:a.b.c.d` still matches its IPv4 network.
- A request from any other address keeps its own address, and its `X-Forwarded-For` is ignored.
- `X-Forwarded-Proto` and `X-Forwarded-Host` are never read. Scheme and host still come only from `SLIDEWORKS_PUBLIC_URL`.

The rate limits count an IPv4 client by its address and an IPv6 client by its /64, because one IPv6 host normally holds a whole /64. Make sure the proxy adds the client's address to `X-Forwarded-For` rather than passing a client's header through unchanged. Caddy and Traefik do by default, and nginx does with `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.

```bash
# .env, with Caddy on the same Docker network as SlideWorks
SLIDEWORKS_TRUSTED_PROXIES=172.18.0.0/16
```

When you trust a whole Docker network like this, either don't publish port 8080 at all, or publish it on localhost only (`127.0.0.1:8080:8080`, as `docker-compose.yml` does). Never publish it on every interface. The proxy is then the only way in from outside the host. Under rootless Docker or Docker Desktop, a request sent straight to a published 8080 can arrive from an address inside the trusted network, and its own `X-Forwarded-For` would then pick its rate-limit key.

A Caddy example:

```
slides.example.com {
    reverse_proxy slide-works:8080
}
```

## Live audience join

An audience joins a live talk on their phones with a six-digit code or a QR code. This works with no extra setup, on the
public URL, at `<SLIDEWORKS_PUBLIC_URL>/j/<code>`. A separate short domain makes the link and the QR code shorter to read out
and scan. This section covers that domain and what the proxy must allow for guests.

### A join domain

1. Choose a short domain, such as `slideworks.live`. Add a DNS record for it that points at the same proxy as the public
   URL (an A or AAAA record, or a CNAME).
2. Get a TLS certificate for it. Caddy and most cloud load balancers do this for you once the proxy has a site block for
   the name; otherwise issue one as you would for the public URL.
3. Route the join domain to the same container, and **keep the `Host` header** the guest's browser sent. SlideWorks tells the
   two domains apart by `Host`, and `X-Forwarded-Host` is never trusted. A proxy that rewrites `Host` to the container's
   name (nginx's `proxy_set_header Host $proxy_host;`, or a load balancer that replaces it) makes every request look like the
   public domain.
4. Set `SLIDEWORKS_JOIN_URL=https://slideworks.live` (in `.env` with Docker Compose) and run `docker compose up -d`, which
   re-reads `.env` where `docker compose restart` does not. Join links, the QR code and the address a join slide prints
   now use it.

```
slides.example.com, slideworks.live {
    reverse_proxy slide-works:8080
}
```

Caddy keeps `Host` by default. With nginx, use `proxy_set_header Host $host;`.

### What the join domain serves

The join domain serves only what a guest needs: the code page (`/join`), the guest page (`/j/<code>` and `/<six digits>`),
the guest API (`/api/join/*` and `/api/images/*`), the realtime hub (`/hubs/deck`), the app's assets, `/favicon.svg`, `/health` and the two phone app-link files under `/.well-known` (see [Phone app links](#phone-app-links)). Its `/` redirects to `/join`. Every other path redirects (302) to the same path on the public URL, so the app, the
API and the agent endpoints are never reachable under the join domain. The public URL serves the guest pages as well.

### Guests need cookies

A guest is identified by the `sw_guest` cookie: 128 random bits, `HttpOnly`, `SameSite=Lax`, set for 12 hours (and `Secure` on https) and
scoped to the host that set it. SlideWorks sets it on the first lookup and uses it to count each guest once, so a guest who has
cookies blocked can't join. A guest who opens the public URL and the join domain is two guests.

When a deck has files for the audience, a guest also gets `sw_files_<code>`, so they can download them for 7 days after the talk: `HttpOnly`, `SameSite=Lax`, `Secure` on https, kept for 10 days from the last time it was set. It holds the deck and the guest's last few ids, encrypted with the same keys as the session cookie, and only the file routes of that code read it. Losing those keys means guests lose their after-talk downloads.

### Code guessing limit

To stop people guessing codes, each caller address gets 10 wrong codes a minute. Once they are used up, every lookup from
that address gets a 429 `too_many_attempts` until the minute ends, including a correct one. A correct code never counts
towards the 10. A caller can also have at most 100 lookups in flight at once. The caller address is the client IP, grouped
by /64 for IPv6, and it comes from `X-Forwarded-For` only when `SLIDEWORKS_TRUSTED_PROXIES` covers your proxy (see above). A
venue whose guests all share one address, such as one office or conference network behind NAT, shares one budget, so a room
of guests who mistype codes can lock the whole venue out for up to a minute. A correct code never uses up the budget, but while
the address is locked out, guests with the right code are refused too. They get in once the minute ends. Phones already
following keep their screen and retry by themselves.

### Realtime through the proxy

Guests follow the presenter over the `/hubs/deck` hub. It uses WebSockets, and falls back to Server-Sent Events and then
long polling when a network blocks them. Your proxy must pass WebSocket upgrades. With more than one instance, WebSockets need no sticky sessions, but the fallbacks do (see [Running more than one instance](#running-more-than-one-instance)). For the fallbacks it must also not
buffer responses on `/hubs/deck` and must allow long-lived requests: with nginx, `proxy_buffering off;` and a
`proxy_read_timeout` of at least 100 seconds.

### Phone app links

The SlideWorks phone app claims join links for the hosted instance only. A self-hosted instance that runs no build of the app can leave `SLIDEWORKS_APPLE_APP_ID` and `SLIDEWORKS_ANDROID_CERT_SHA256` unset, and its join links open the browser as before. Otherwise the server answers two anonymous files, each a plain 200 `application/json` with no redirect, on the public host and on the join host:

- `/.well-known/apple-app-site-association`, from `SLIDEWORKS_APPLE_APP_ID`.
- `/.well-known/assetlinks.json`, from `SLIDEWORKS_ANDROID_CERT_SHA256`.

Each is a 404 while its setting is empty. The join domain serves only these two paths under `/.well-known`; the OAuth metadata stays on the public URL. Your proxy must forward `/.well-known/*` on the join domain as well as the public one, with no redirect, caching rewrite or authentication in front of them: Apple and Google fetch these files directly.

### Identity-aware proxies

An identity-aware proxy sits in front of SlideWorks and only forwards requests once someone has signed in to the proxy itself. SlideWorks can sign people in from that proxy in two different ways.

**Proxy sign-in (recommended).** Set the `SLIDEWORKS_AUTH_PROXY_*` settings so SlideWorks reads who the proxy authenticated.

- **Token mode.** Set `SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER` to the header your proxy adds (often the same name as a normal bearer header). Set `SLIDEWORKS_AUTH_PROXY_TOKEN_ISSUER` to the issuer your tokens use. Optionally set audience, claim names, a JWKS URL override, and a sign-out URL.
- **Header mode.** Set `SLIDEWORKS_AUTH_PROXY_EMAIL_HEADER` (and optionally `SLIDEWORKS_AUTH_PROXY_NAME_HEADER`) instead of the token header. The proxy passes plain email and name values. Do not set the token header and the email header together; startup refuses.
- **Not Google.** Proxy sign-in and Google sign-in never run together. If `SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER` or `SLIDEWORKS_AUTH_PROXY_EMAIL_HEADER` is set while `SLIDEWORKS_GOOGLE_CLIENT_ID` or `SLIDEWORKS_GOOGLE_CLIENT_SECRET` is set, the server refuses to start.
- **People.** The first time someone arrives through the proxy, they are **approved** (not pending). A person an admin has **rejected** stays rejected and cannot sign in. If an email later belongs to someone else at the proxy, SlideWorks keeps the existing account row (access, admin flag, and any Google subject stored from before) and only updates the display name when the proxy sends one and the person has not set their own. Proxy sign-in does not create pending rows.
- **Names.** A name the proxy sends is used as it is when it has a space. A handle without one, such as `jordan.lee`, is stored as `Jordan Lee`. When the proxy sends no name, an email address, more than 100 characters or control characters, a new person is named from the part of their email before the `@` in the same way. An existing person keeps their stored name, unless it is still that part of the email unchanged and they never set their own, in which case it becomes the readable one the next time SlideWorks signs them in. Someone who already has a session and whose proxy sends no name is signed in again only after they sign out, their session expires or they use another browser.
- **Sign out.** When `SLIDEWORKS_AUTH_PROXY_SIGN_OUT_URL` is set, the header's sign-out control clears the SlideWorks cookie and then opens that URL (a path on the same host or an absolute URL). When proxy sign-in is on and no sign-out URL is set, the menu hides sign-out.

Your install notes—not this repository—hold the concrete issuer, audience, claim names, and the list of URLs your proxy should skip (so guests and agents are not forced through proxy login). SlideWorks itself skips reading the proxy identity on these path prefixes: `/api`, `/hubs`, `/health`, `/.well-known`, `/oauth/token`, `/oauth/register`, `/oauth/revoke`, `/mcp`, `/j`, `/join`, and `/d`. **`/oauth/authorize` is not skipped**, so agent consent still goes through the proxy. Configure the proxy accordingly. **Upgrading:** `/join` is new on this list, so add it to your proxy's skip list, or guests opening the join page are asked to sign in to the proxy.

With proxy sign-in configured, the phone app still works: device sign-in codes are minted from the web session as usual.

**Phone-only refusal.** When the proxy is one SlideWorks does **not** verify—no `SLIDEWORKS_AUTH_PROXY_*` identity setting—set `SLIDEWORKS_IDENTITY_PROXY=true` instead. The server then answers `POST /api/auth/device-sessions/codes` with 400 `identity_proxy`, and the confirm page and the app show that message. That is for deployments where every path is behind proxy login and the server never reads a proxy token. It does not sign anyone in on the web either; use proxy sign-in when people should open SlideWorks in a browser.

### Reverse-proxy access logs

SlideWorks logs no request query strings, but a reverse proxy usually does. On `/hubs`, the phone app sends its device secret as the `access_token` query value, and a guest's id as `guest`, because a WebSocket can't carry a header. Both are credentials, so strip their values from your proxy's access logs for `/hubs`, or drop the query string from those log lines. For nginx, log `$uri` rather than `$request_uri` for `/hubs`; for Caddy, remove the `access_token` and `guest` query keys with a `query` filter in the log encoder.

A path under `/api/join/downloads/` (with or without a language segment before `/api`) ends in a token that gets its holder one file for 10 minutes. SlideWorks cuts the token from its own logs; do the same in your proxy's, or leave those requests out.

The file addresses an agent gets also end in a token. They're under `/api/deck-files/uploads/` and `/api/deck-files/downloads/`, and each lasts 10 minutes. An upload address adds one file once, and a download address reads one file. SlideWorks cuts these tokens from its logs too. Do the same in your proxy's logs for both paths, or leave those requests out.

## Translation models

SlideWorks translates live speech and audience questions with models you run yourself, on CPU. Each model is one [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server` container on a private network; SlideWorks calls its OpenAI-compatible `/v1/chat/completions`. With only these models, nothing leaves your host; [OpenRouter models](#openrouter-models) are the one exception, and are off until you set a key. This is optional: with no models configured the server runs as before, nothing is translated, and the admin page at `/admin/translations` says so.

### What happens with no models

With no models configured, the **Models and pairs** tab of `/admin/translations` shows only "No translation models are set up on this server. Add an OpenRouter model here, or add self-hosted models under `Translation:Models` in the server config. Until then nothing is translated." Every call to translate fails as not configured, and each feature falls back to the original text:

- Guests who read in another language get live subtitles as heard, with the "not translated" marker.
- The big screen's captions language picker still offers the deck's languages. That is because it lists the deck's translation languages, not the languages a model can reach. Pick Thai on an English talk, and the big screen still shows English.
- Slide translations are not affected. They are written ahead of time, by an agent or by hand, and stored with the deck, so a deck can show Thai slides on a server that has no model.

So if the big screen or a guest shows the heard words when you expected a translation, check this admin page first.

### One model is enough

`src/docker-compose.yml` has two such services, `llm-hymt2` and `llm-translategemma`, under the `translation` profile. They publish no ports and sit on an internal network that only SlideWorks joins.

You don't need both. Hy-MT2 1.8B supports every language SlideWorks offers, uses about 1.1 GB of RAM and can be called with the glossary and context, so it is the one to start with. To run it alone:

1. Copy in only its GGUF file.
2. Uncomment only the `Translation__DefaultModel` and `Translation__Models__0__*` lines in the compose file.
3. Start only its service: `docker compose -f src/docker-compose.yml --profile translation up -d slide-works llm-hymt2`.

Add TranslateGemma later as model `1` if you want a second model to compare or to use for some pairs.

### Get the models

The compose file expects two GGUF files in the `llm-models` volume, mounted read-only into both services:

| Model | File | Licence |
|---|---|---|
| Hy-MT2 1.8B (Tencent), about 1.1 GB of RAM | `Hy-MT2-1.8B-Q4_K_M.gguf` | Apache 2.0 |
| TranslateGemma 4B (Google), about 2.5 GB of RAM | `translategemma-4b-Q4_K_M.gguf` | Gemma Terms of Use |

Download a Q4_K_M GGUF of each from its model page on Hugging Face (the publisher's own repository where one exists, otherwise a GGUF conversion of it), read the licence there, and keep the file names above or change `-m` in the compose file. Copy them in once, with the volume mounted writable by a throwaway container:

```sh
docker compose -f src/docker-compose.yml --profile translation create
docker run --rm -v src_llm-models:/models -v "$PWD":/in:ro alpine \
  cp /in/Hy-MT2-1.8B-Q4_K_M.gguf /in/translategemma-4b-Q4_K_M.gguf /models/
```

Compose names the volume `src_llm-models` when run from `src/`; `docker volume ls` shows the real name. Hy-MT2 supports every language SlideWorks offers, including Cantonese (`yue`). TranslateGemma does not support Cantonese, so it can't be picked for a pair that includes it. TranslateGemma's template takes only the text and the two language codes, so it is called without the glossary and context; Hy-MT2 gets them.

### Tell SlideWorks about them

Which models exist is server configuration, not admin-panel data. Uncomment the `Translation__*` lines on the `slide-works` service in `src/docker-compose.yml` together with starting the profile:

```sh
docker compose -f src/docker-compose.yml --profile translation up -d
```

The keys are standard .NET configuration binding, so they keep the double underscores and have no `SLIDEWORKS_` prefix. They are the second exception after `RenderTokens__Key`. The same settings as `appsettings.json` look like this:

```json
{
  "Translation": {
    "DefaultModel": "hy-mt2-1.8b",
    "Models": [
      {
        "Id": "hy-mt2-1.8b",
        "DisplayName": "Hy-MT2 1.8B",
        "Endpoint": "http://llm-hymt2:8080",
        "Adapter": "HyMt2",
        "Languages": ["en", "th", "ja", "yue"],
        "TimeoutMs": 4000,
        "Parallel": 2,
        "Licence": "Apache 2.0"
      },
      {
        "Id": "translategemma-4b",
        "DisplayName": "TranslateGemma 4B",
        "Endpoint": "http://llm-translategemma:8080",
        "Adapter": "TranslateGemma",
        "Languages": ["en", "th", "ja"],
        "TimeoutMs": 6000,
        "Parallel": 1,
        "Licence": "Gemma Terms of Use"
      }
    ]
  }
}
```

In the environment, the first model is `Translation__Models__0__Id`, `Translation__Models__0__Endpoint`, and so on, and each language is its own key: `Translation__Models__0__Languages__0=en`, `Translation__Models__0__Languages__1=th`. The compose file lists all of them.

| Key | What it does |
|---|---|
| `DefaultModel` | The model's `Id` that translates every pair with no override. It seeds the admin panel's default once; after that the admin panel owns the default and the per-pair overrides, and changes apply without a restart. |
| `Id` | A unique name, used in the admin panel and in metrics. |
| `DisplayName` | What the admin panel shows. |
| `Endpoint` | The base URL of the model's `llama-server`, an absolute `http` or `https` URL. SlideWorks polls `<Endpoint>/health` every 30 seconds. |
| `Adapter` | `HyMt2` or `TranslateGemma`: how the prompt is built for that model. |
| `Languages` | The language codes it may translate, from `src/contracts/languages.json`. |
| `TimeoutMs` | How long one call may take, in milliseconds, including any wait for a free slot. A timeout gives "not translated" for that sentence. |
| `Parallel` | How many calls run at once, at least 1. It must equal the container's `-np`. |
| `Licence` | Optional, shown on the model's card. |

A bad entry (an empty or duplicate `Id`, an `Endpoint` that isn't an absolute URL, an unknown language code, a `TimeoutMs` or `Parallel` below 1) stops startup with a message naming the key. An empty `Models` list is valid.

A model's `Languages` only lets it translate between those codes. Leave a language out, and every pair that includes it has no model.

### OpenRouter models

Besides your own llama.cpp models, an admin can add models that run at [OpenRouter](https://openrouter.ai), a hosted service. Use this when you have no spare CPU, or to compare a hosted model against yours. It is off until you give SlideWorks a key.

**The key.** Create a key at OpenRouter that SlideWorks alone uses, and set it as `Translation__OpenRouter__ApiKey`. In `src/docker-compose.yml` that is filled from `SLIDEWORKS_OPENROUTER_API_KEY` in your `.env`, the way `RenderTokens__Key` is filled from `SLIDEWORKS_RENDER_TOKEN_KEY`. One key serves every OpenRouter model. A blank value counts as not set. With no key the server still starts, the add button on `/admin/translations` says to set `Translation__OpenRouter__ApiKey`, and OpenRouter models already saved are down with "No OpenRouter key on the server".

**Give the key a credit limit.** On OpenRouter, set a credit limit on the SlideWorks key. Each OpenRouter card shows **Credit left**: what remains of that limit, or "No limit" when the key has none. Without a limit the card cannot warn you before the money runs out.

**Adding and removing.** Models are added on `/admin/translations`, not in config: server config cannot declare an OpenRouter model, and the models table above and your self-hosted config stay as they are. Type the model's OpenRouter name, such as `google/gemini-2.5-flash-lite`; the server checks it against OpenRouter on save. An OpenRouter model can be the default or a pair override like any other, and you can add several. A model is edited by removing it and adding it again. Removing one is a soft delete: its pairs go to the default model, and the current default can't be removed until you pick another.

**What leaves your server.** Live speech and audience questions in a pair routed to an OpenRouter model are sent to OpenRouter, and on to whichever provider OpenRouter picks to run the model. Every OpenRouter card says so, and `· OpenRouter` follows the name in every model dropdown. Pairs routed to your own models stay on your host. Decide whether that is acceptable for your talks before you add one.

**The two switches.** Each OpenRouter model is added with two switches, both on by default:

- **Only providers that don't keep the text:** sends `provider.data_collection = deny`, so OpenRouter only routes to providers that say they don't store or train on the text. Fewer providers may be eligible.
- **Reasoning off:** sends `reasoning.enabled = false`, so the model answers at once instead of thinking first. A model that insists on reasoning refuses this and shows as unreachable in **Try it**; remove it and add it again with the switch off.

The card lists the switches that are on, as "Sent with provider.data_collection = deny · reasoning.enabled = false".

**Health.** Every 30 seconds each instance asks OpenRouter once about the key (`GET /api/v1/key`), unless there is no key or no OpenRouter model, in which case it makes no request. The answer marks every OpenRouter model. A model that is down sends its pairs to the default model, as for any model that is down.

| Label | What it means | What to do |
|---|---|---|
| Reachable | The key works and has credit. | Nothing. |
| Not checked yet | No check has answered yet. | Wait up to 30 seconds. |
| Unreachable for N min | No answer in 2 seconds, or an unexpected status. | Check the server's outbound access to `openrouter.ai`, and OpenRouter's status page. |
| OpenRouter refused the key for N min | OpenRouter answered 401. | Check `Translation__OpenRouter__ApiKey`: the key may be mistyped, disabled or deleted. |
| Out of OpenRouter credit for N min | The key's limit is used up, or OpenRouter answered 402. | Add credit, or raise this key's limit, on OpenRouter. |
| No OpenRouter key on the server | `Translation__OpenRouter__ApiKey` is unset. | Set it and restart. |
| OpenRouter's key check sent an answer SlideWorks couldn't read for N min | OpenRouter answered 200 with a body SlideWorks doesn't understand. | Usually temporary; if it lasts, report it as an issue. |

Known gap: an account whose balance is negative, with a key that has no limit, reads "No limit" and reachable while its calls fail. Set a limit on the key to see the problem on the card.

### Run the models somewhere else

The compose file is one way to run the models; SlideWorks only needs an HTTP address for each one. Use another way, such as a separate host, Kubernetes or a container platform, when SlideWorks doesn't run under that compose file. For each model, run:

- **The image:** `ghcr.io/ggml-org/llama.cpp:server-b12375`, the llama.cpp release the compose file pins.
- **The command:** the one the compose file gives that model, for example:
  ```
  -m /models/Hy-MT2-1.8B-Q4_K_M.gguf --host 0.0.0.0 --port 8080 -c 4096 -np 2
  ```
- **The model file:** the GGUF at the path `-m` names. Mount it read-only, or build it into an image `FROM` the llama.cpp one.
- **Resources:** CPU only, with at least the model's RAM from the table above plus a few hundred MB. Give it its own cores: decoding uses every core it gets, and sharing them with SlideWorks slows both.

Then set that model's `Endpoint` to the address SlideWorks reaches it at:

- **Address form:** for example `http://llm-hymt2.translation.svc:8080` in Kubernetes, or `http://10.0.0.5:8080` on a private network.
- **Base URL only:** give the base URL with no path. SlideWorks adds `/v1/chat/completions` and `/health` itself.
- **Every instance:** with more than one SlideWorks instance, each must reach the address. Each one checks its health on its own.
- **Keep it private:** `llama-server` has no sign-in of its own, so anyone who can reach it can use it. Don't publish its port to the internet. Restrict it to the SlideWorks hosts with a firewall rule or a network policy.

`llama-server` answers `/health` with 503 while the model loads, which takes up to a minute. It answers 200 once the model is ready.

### Check it works

After the server restarts with models configured:

1. **Model cards:** open the **Models and pairs** tab of `/admin/translations`.
   - Each model's card says **Reachable**. **Not checked yet** clears within 30 seconds.
   - **Unreachable for _n_ min** means SlideWorks can't reach `<Endpoint>/health`. Check the address from the SlideWorks host or container, for example with `curl <Endpoint>/health`.
2. **Routes:** in the same tab, the map of every pair shows the pairs you need (such as `en` ↔ `th`) going to a model. A pair marked "not translated" has no model that lists both its languages.
3. **Try it:** in the **Try it** tab, translate a sentence. It should come back translated, in about the time you measured with `llama-bench`.
4. **Live talk:** in a live talk with **Captions** on, set the big screen's language to one of the deck's languages and speak. Each finished line switches to that language. The line still being spoken stays as heard until its phrase ends.

### Logs that point at the cause

The server logs a line for each caption that fails to translate: `Caption <deck> seq <n> to <language> was not translated: <outcome>`. The outcome says why:

| Outcome | Cause |
|---|---|
| `NotConfigured` | No model covers that pair. Either `Translation:Models` is empty, or no model lists both languages. |
| `Unreachable` | The pair's model is down by its health check, or the call failed. The health poller logs `Translation model <id> is Down` when it changes state. |
| `TimedOut` | The call took longer than `TimeoutMs`, including the wait for a free slot. Raise `TimeoutMs`, or lower `-np` and `Parallel` on a small CPU. |
| `NotSupported` | The model picked for the pair, through an override in the admin panel, doesn't list both languages in its `Languages`. |

### Set Parallel and TimeoutMs

`-np` in the compose file is the number of requests a `llama-server` decodes at once, and each slot gets `-c` divided by `-np` tokens of context. `Parallel` in SlideWorks must have the same value: more, and requests queue inside the container while their `TimeoutMs` clock runs; fewer, and the container idles.

Pick both numbers by measuring on the machine that will run the models, before you deploy. `llama-bench` is part of llama.cpp (a release build, or the project's `full` Docker image, which includes it). Run it on the model files in the volume, for example:

```sh
llama-bench -m Hy-MT2-1.8B-Q4_K_M.gguf -p 64 -n 32 -t <cores>
```

Read the generation speed (`tg` tokens per second) and take the time for a typical sentence (about 30 tokens out) as the single-call latency. Each extra slot shares the same CPU cores, so raise `-np` only while the per-call time stays within your target. Then set `TimeoutMs` to a few times the typical sentence time, so a slow call fails cleanly and a subtitle never waits twice. The admin panel's Try it box shows the real time of a call, and each model's card shows its median and 95th-percentile time over the last hour, to check the numbers once it runs.

### Metrics and logs

Every translation call records its model, language pair, outcome, source (`live` or `try`), latency and token counts, and nothing else. **The text being translated, and its translation, is never logged or put in a metric or trace**, in either the console or Seq logs. It is stored only while an admin keeps a [translation log](live-speech.md#translation-log), which is off by default.

Metrics are `System.Diagnostics.Metrics` instruments in the meter `SlideWorks.Translation` (`slideworks.translation.requests`, `slideworks.translation.duration`, `slideworks.translation.tokens.in` and `slideworks.translation.tokens.out`). There is no public `/metrics` endpoint. Set `SLIDEWORKS_OTLP_ENDPOINT` to export them over OTLP (http/protobuf), every 30 seconds. The value is the full metrics URL, used as is: for VictoriaMetrics it is `http://<host>:8428/opentelemetry/v1/metrics`. Unset, nothing is exported. The export uses cumulative temporality, which VictoriaMetrics accepts.

## 4. Sign in

Open the public URL and sign in with Google using the admin email. You land on the decks library. Anyone else who signs in waits on `/pending` until you approve them on `/admin/users`. The **Admin** link in the header shows how many people are waiting.

## 5. Connect an agent

Agents use the MCP server at `<SLIDEWORKS_PUBLIC_URL>/mcp`. It has a built-in OAuth server, so an agent needs only that URL. There is no API key to copy. The agent registers itself, opens a browser for you to sign in and approve it on a consent page, and then acts as you. It can see and change only the decks you can. You must be an approved person to approve an agent.

The decks library shows a **Connect an agent** banner with the URL to copy. That URL is `<SLIDEWORKS_PUBLIC_URL>/mcp` unless `SLIDEWORKS_MCP_URL` is set, in which case the banner copies that address. The server still serves MCP at `/mcp` on the public host, and OAuth still names `<SLIDEWORKS_PUBLIC_URL>/mcp` as its resource. Set `SLIDEWORKS_MCP_URL` when a gateway in front of `/mcp` is the address an agent must use.

**Claude Code:**

```bash
claude mcp add --transport http slideworks https://slides.example.com/mcp
```

Then run `/mcp` in Claude Code and choose **Authenticate** for `slideworks`.

**Claude Desktop and claude.ai:** in **Settings → Connectors**, choose **Add custom connector**, name it SlideWorks and enter the `/mcp` URL. Claude connects from Anthropic's servers, so the URL must be reachable from the internet over HTTPS.

**VS Code** (`.vscode/mcp.json` in a workspace, or the user `mcp.json`):

```json
{
  "servers": {
    "slideworks": { "type": "http", "url": "https://slides.example.com/mcp" }
  }
}
```

**Cursor** (`~/.cursor/mcp.json`, or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "slideworks": { "url": "https://slides.example.com/mcp" }
  }
}
```

Other MCP clients that support the streamable HTTP transport and OAuth discovery work the same way.

Agent tokens last an hour and refresh for 30 days. When an admin revokes a person, their agents' tokens stop working too.

## 6. Build a deck

Ask the agent for a deck, for example: "Make a 10-slide deck on why small batches beat big plans, with a chart and a closing call to action." The agent works with these tools:

| Tool | What it does |
|---|---|
| `list_layouts`, `list_blocks` | The 41 layouts, their slots and limits, and the inline blocks. `detail` `compact` leaves the schema out: each slot is a short `{name, kind, required, max}` entry, and the icon names and blocks are listed once. Icon, emphasis and callout schemas are shared in `$defs` on the full response |
| `create_deck` | Creates a deck with a title and optional parts. `like` copies another deck you own: its template, palette and colours, logo, chrome, draft mark and talk length |
| `add_slide`, `update_slide`, `move_slide`, `delete_slide`, `set_notes` | Change slides. The server checks each slide against its layout and names the field that broke. A poll slide can take its settings in the same call, including a free-text or word-cloud question (`answers` `text` or `cloud`, with no options). A `scales`, `ranking`, `points`, `grid`, `guess` or `pin` slide takes `results` and `opens` the same way, and a `guess` slide also `answer`, its real number. Polls and questions also take `limit`, a [time limit](audience.md) in seconds. A `quiz` slide needs `quiz`, with its correct answers ([audience.md](audience.md#quiz)). A poll slide with a round open can't be deleted or given another layout, and its options can't shrink or change order, until the poll is closed. A question slide with a round open can't be deleted or given another layout either, and only its wording can change ([audience.md](audience.md#editing-a-question)) |
| `update_poll` | Changes a poll slide's settings: one pick or up to some, when the room sees the counts, the correct answer, when it opens, and whether answers are choices, free text or a word cloud. On a `scales`, `ranking`, `points`, `grid`, `guess` or `pin` slide, only when results show and when it opens, and on a `guess` slide the real number. All of them take `limit`, the time limit (0 removes it). Refused while a round is open, except a change of `limit` alone. Refused on a quiz slide |
| `add_poll_option` | Appends an option to a poll slide, up to 8. Allowed while a round is open, and the phones show it at once. Polls only |
| `open_poll`, `close_poll` | Opens or closes a poll or question slide's round on a deck a person has taken live. They need edit access; revealing counts, showing the answer and starting a new round stay with the presenter. Refused on a quiz slide, which only the presenter runs |
| `get_poll_results` | A poll or question slide's rounds for each time the deck went live: the option texts each round ran with (kept when the options change later), answered, joined, response rate (capped at 1) and the count per option. Each round says whether it is still open (then its numbers are live). Never who picked what. A question's round has its `type`, `settings` and `results` instead of a count per option. A quiz slide gives its leaderboard and each question's totals ([audience.md](audience.md#what-is-kept-and-who-can-read-it)). The slide's [quick polls](audience.md#quick-polls) somebody answered come as `quickPolls`, a word cloud's rounds with their words and a short text's with its first 200 texts, hidden ones left out; leave `slide` out for those of the whole deck |
| `update_qa` | Changes a deck's audience Q&A settings, live or not: questions open, closed or off, review first, names allowed, reactions, and where a shown question appears (any slide or the Q&A slide). With a slide number it sets that slide's own questions and reactions switches instead. Answers with the settings as a sentence and as fields |
| `get_questions` | The questions the room asked, for each time the deck went live, newest session first: the text, the name the asker chose to show, the state (waiting, open, answered or hidden), the votes and when it was asked, with the session's counts. `state` keeps one state. It reads stored questions, so past sessions still show when questions are off. Never who asked or upvoted. Approving, hiding, answering and showing stay with the presenter |
| `upload_image` | Returns a one-time upload URL for a PNG, JPEG, WebP or GIF of up to 10 MB |
| `upload_images` | Starts up to 30 of those uploads in one call. Each file is still PUT to its own URL |
| `try_page` | Previews one page: returns the steps and a script that draw its slides as pictures on the agent's computer, or with [server previews](#server-previews) on, draws the slides on the server and gives you a link to them that lasts 24 hours. No deck is made. See [previews.md](previews.md) |
| `preview_deck` | A picture of each slide of a deck you own, with the problems found and the player link. A slide without a picture has a URL for the agent to screenshot. With [server previews](#server-previews) on, there is no such URL and the answer names any slide that wasn't drawn. See [previews.md](previews.md) |
| `upload_deck_file` | Starts a one-time upload of a [file to keep with a deck](#files-kept-with-a-deck) you own or can edit, and returns a `curl` line. The file exists once the upload has finished. With `replaces`, the upload is a new version of that file |
| `list_deck_files` | The files of a deck you own or can edit: id, name, size, version, slide numbers, note and a download URL that lasts 10 minutes |
| `update_deck_file` | Renames a file, changes its note or sets the slides it belongs to |
| `remove_deck_file` | Removes a file from a deck. Its versions are kept. The tool tells the agent to ask you first |
| `upload_page_file`, `get_page_file` | Add a file of up to 10 MB to a page you own or can edit, or read a file that comes with a page you can see. See [playbooks.md](playbooks.md) |
| `image_guide` | Which picture to make when the `code`, `chart` and `bars` layouts can't show it: the guide, or with a `kind` that picture's data fields and a `draw.mjs` script that draws it on the agent's computer. With [server previews](#server-previews) on, the server draws the picture instead. See [previews.md](previews.md) |
| `chart_guide`, `data_guide` | Read-only guides in Markdown: which chart shows a number and how SlideWorks draws it, and how to summarise raw data into one |
| `set_sharing` | Private, anyone with the link, or named people. On a deck that holds others it covers them too |
| `set_parent` | Puts a deck inside another, or takes it out. To put one inside, it must be yours and you need Can edit on the other deck. See [deck-groups.md](deck-groups.md) |
| `create_folder`, `rename_folder`, `delete_folder`, `move_to_folder` | Your folders on the Decks page, which nobody else sees. Deleting a folder keeps its decks |
| `pin_deck` | Pins a deck to the top of your Decks page, or unpins it |
| `delete_deck`, `list_deleted_decks`, `restore_deck` | Move a deck you own to Trash, list what is there and restore it. Deleting and restoring need your confirmation. A deck that holds others [takes your own decks inside with it](deck-groups.md#deleting-and-restoring) |
| `list_decks`, `get_deck`, `get_deck_url` | Read decks back and get the link to present. `list_decks` also lists decks you can only view (`access` `read`), while `get_deck` needs edit access. Both give each deck's `folder`, `pinned`, `parent` and `hidden_parent` (your deck is inside one that is no longer shared with you by name or through a team, though its link may still open it), and `list_decks` your `folders`. `get_deck` also returns the Q&A settings as `qa` and each session's reaction totals as `reactions`, and lists under a slide's `files` the id and name of each [file](#files-kept-with-a-deck) that belongs to it. With `detail` `summary` the slides are cut down to number, layout, part, headline (120 characters at most) and `files`; `qa` and `reactions` stay |

Open the link the agent returns, or find the deck in the library. The deck page shows the slides, the speaker notes and a log of every change, with the agent's name. **Present** opens the player, which works with the keyboard, clicks and swipes on a laptop or a phone.

## Development

See the README's "Run locally". In Development, `appsettings.Development.json` sets `SLIDEWORKS_PUBLIC_URL=http://localhost:3000`, the Vite dev server's origin, and points the database and images at local relative paths. Vite proxies `/api`, `/hubs`, `/mcp`, the OAuth endpoints, `/.well-known`, `/signin/*` and `/signin-google` to Kestrel on :5510. Always open http://localhost:3000, and connect a local agent to `http://localhost:3000/mcp`.

To develop the phone app against a local server, a phone on your network must reach Kestrel, so bind every interface and set the public URL to the address the phone uses:

```bash
ASPNETCORE_URLS=http://0.0.0.0:5510 SLIDEWORKS_PUBLIC_URL=http://192.168.1.20:5510 dotnet run --project src/SlideWorks.WebApi
```

Type exactly that address into the app's Sign in screen: the confirm page's origin is `SLIDEWORKS_PUBLIC_URL`, and the app accepts a sign-in only from the address it was given. An Android emulator reaches the host at `http://10.0.2.2:5510` and an iOS simulator at `http://localhost:5510`; use those as the public URL for the same reason. Add that address's `/signin-google` to the Google client's redirect URIs.

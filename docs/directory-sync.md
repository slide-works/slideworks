# Teams from your own directory

People can share a deck, a playbook or a page with a team instead of typing every email address. SlideWorks learns which teams exist from a script you write. It runs that script on a schedule, inside the container, and the script sends the whole list of teams. There is nothing to set up for a particular directory product: if your script can print JSON, it works.

## How it works

1. You add a script to the image that fetches your teams and turns them into [the JSON below](#the-json).
2. The script pipes that JSON into `slideworks-directory-sync`, which is already in the image.
3. `slideworks-directory-sync` compares the list with the teams SlideWorks has, then creates, updates and deletes teams until they match.
4. SlideWorks records the result, and an admin sees it under **Admin**, on the **Team directory** tab (`/admin/directory`).

The sync talks to SlideWorks on a second port that listens only on the container's loopback address. The public port answers 404 for everything under `/scim`.

A team that someone already shares with stays up to date on its own. Someone who joins it gets in without another share, and someone who leaves loses the access the team gave them. They keep any access they were given by email. The change applies from their next request.

## Settings

All of them are environment variables on the SlideWorks container. `src/docker-compose.yml` passes each one through from your `.env`, and an empty value counts as unset.

| Variable | Default | What it does |
|---|---|---|
| `SLIDEWORKS_DIRECTORY_PORT` | unset (off) | Turns the team directory on. Pick a free port other than 8080, such as `8081`. Don't publish it. |
| `SLIDEWORKS_DIRECTORY_NAME` | `Team directory` | What people see the directory called, up to 40 characters. |
| `SLIDEWORKS_DIRECTORY_SYNC_COMMAND` | unset | A shell command, run with `/bin/sh -c`, that fetches your teams and pipes them into `slideworks-directory-sync`. It needs the port. Unset, SlideWorks runs nothing and you [run the sync yourself](#run-it-by-hand). |
| `SLIDEWORKS_DIRECTORY_SYNC_SCHEDULE` | `06:00,18:00` | Times of day in UTC, as `HH:mm`, separated by commas. |
| `SLIDEWORKS_DIRECTORY_SYNC_TIMEOUT_MINUTES` | `10` | How long one run may take before it is stopped, 1 to 120. |
| `SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT` | `20` | The largest share of its teams one sync may delete, 0 to 100. Only `slideworks-directory-sync` reads it. |

The server refuses to start, naming the setting, if the port isn't a number from 1 to 65535 or can't be bound, if the schedule or the timeout can't be read, if the name is too long, or if there is a sync command and no port.

### When the command runs

- At each time in the schedule. When there is more than one instance, one of them runs it.
- As soon as the server starts, if no scheduled run has happened yet. With a new setup, the first sync runs on the first start.
- Once at startup if a scheduled time passed while the server was down, however many times were missed.

A run that fails waits for the next time. To try again sooner, [run it by hand](#run-it-by-hand).

The command gets the server's environment, so it can read every secret SlideWorks has. It also gets `SLIDEWORKS_DIRECTORY_URL` and `SLIDEWORKS_DIRECTORY_RUN_ID`, which `slideworks-directory-sync` uses to find SlideWorks and to report the result. What the command prints on standard error goes to the server log, so don't print email addresses or tokens there. Its standard output is dropped.

Stopping or timing out a sync kills the command and its children, but not a process that has already detached from it, so a sync command must not leave work in the background.

## The JSON

`slideworks-directory-sync` reads one JSON value on standard input, in UTF-8:

```json
{
  "groups": [
    { "id": "t-1", "name": "Design", "emails": ["sam@example.com", "alex@example.com"] },
    { "id": "t-2", "name": "Platform", "emails": [] }
  ]
}
```

- `id` is your directory's own id for the team, 1 to 256 characters, and each team needs a different one. Teams are matched by it, so a team can be renamed and keep its shares. A new id is a new team.
- `name` is what people see, 1 to 200 characters. Spaces at the ends are trimmed.
- `emails` is everyone on the team, and it must be there. An empty team is `"emails": []`. Each address is trimmed and lower-cased, and a repeat counts once. An entry that isn't an email address is skipped, and the number skipped goes to standard error.
- A team can have up to 5,000 people.

The list is the whole truth: a team that isn't in it is deleted. If your directory returns pages, fetch all of them before you pipe anything in.

## A stand-in script

[`examples/directory-sync.sh`](examples/directory-sync.sh) reads a made-up directory at `https://directory.example/teams`:

```bash
#!/usr/bin/env bash
set -euo pipefail

# Fetched whole before anything else runs, so a failed request never reaches the sync.
teams=$(curl -fsS --max-time 120 https://directory.example/teams)

jq '{groups: [.teams[] | {id: .key, name: .title, emails: [.members[].email]}]}' <<<"$teams" \
  | slideworks-directory-sync "$@"
```

Replace the address and the `jq` filter with yours. Keep `set -euo pipefail`, so a step that fails stops the script with a non-zero exit code. `curl -f` makes an HTTP error count as a failure. The image has `bash`, `curl` and `jq`; anything else your script needs, you add to your image.

## Add it to an image

Build SlideWorks as usual, then build your own image on top of it. Put your script and this `Dockerfile.teams` in one folder:

```dockerfile
FROM slide-works
COPY --chmod=755 directory-sync.sh /usr/local/bin/directory-sync
```

```bash
docker build -t slide-works src
docker build -t slide-works-with-teams -f Dockerfile.teams .   # in that folder
```

In `src/docker-compose.yml`, replace `build: .` with `image: slide-works-with-teams`, then set this in `src/.env`:

```bash
SLIDEWORKS_DIRECTORY_PORT=8081
SLIDEWORKS_DIRECTORY_NAME=Company directory
SLIDEWORKS_DIRECTORY_SYNC_COMMAND=/usr/local/bin/directory-sync
```

If your script needs a secret, such as a token for your directory, add it to the service's `environment:` list in the compose file. Compose doesn't pass the rest of `.env` into the container.

With more than one instance, every instance needs the same image and the same settings.

## Run it by hand

```bash
docker compose exec slide-works /usr/local/bin/directory-sync
```

The result is recorded like a scheduled run. Wait for a scheduled run to finish before you start one.

A sync that would do something drastic is refused. After you have checked that the list is right, `--force` applies it:

```bash
docker compose exec slide-works /usr/local/bin/directory-sync --force
```

`--force` passes a list with no teams, a list whose teams have nobody on them, and a sync that would delete more than the limit. It doesn't pass JSON the sync can't read. To change the limit for one run, use `--max-delete-percent <n>`. Both work with the stand-in script because it passes its options on.

You can also use your own scheduler: leave `SLIDEWORKS_DIRECTORY_SYNC_COMMAND` unset and run the command above from it.

`slideworks-directory-sync` exits with 0 when it synced, 1 when it failed, 2 when it refused and 64 when it was called wrongly.

## What the messages mean

An admin sees why the last sync didn't work. The same message goes to standard error when you run it by hand.

| Message | What happened | What to do |
|---|---|---|
| `The script's output wasn't the JSON a sync needs. Nothing was changed.` | The input was empty, cut off or not one JSON value, or a team had no id, name or `emails` list, or two teams had the same id. An empty input usually means your fetch or your `jq` filter failed. | Run your script's steps by hand and look at what they print. |
| `Refused: the script sent no teams. Nothing was changed.` | The list was empty. | Check the directory. Use `--force` if it really has no teams. |
| `Refused: the script sent teams with nobody on them. Nothing was changed.` | Every team was empty, and SlideWorks has people on teams now. | Check how your script reads members. Use `--force` if it is right. |
| `Refused: this sync would delete {n} of {m} teams, and the limit is {p}%. Nothing was changed.` | More teams were missing from the list than the limit allows, often because only part of the list was fetched. | Check that the list is complete. Use `--force` or raise the limit if it is. |
| `The sync stopped part way, after {n} of {m} changes. The next one finishes the rest.` | SlideWorks refused a change or stopped answering. Standard error gives the change's number and the HTTP status, never the team. A team over 5,000 people, a name over 200 characters or an id over 256 gets 400. | For a 400, check your list against those limits. Otherwise run the sync again. |
| `SlideWorks couldn't be reached. Nothing was changed.` | Nothing answered on the port. The result usually can't be recorded either, so an admin sees the exit code message below. | Check `SLIDEWORKS_DIRECTORY_PORT` and that the server is running. |
| `SlideWorks' list of teams couldn't be read. Nothing was changed.` | SlideWorks answered with something unexpected. | Look at the server log. |
| `The sync couldn't work out what to change. Nothing was changed.` | The sync failed while comparing the two lists, for example on a full disk. | Check the space for temporary files, then run it again. |
| `The sync command ended with exit code {n}.` | Your command failed before a result was reported. | Run it by hand. Exit code 127 means a command wasn't found, 126 that a file isn't executable, and 22 that `curl -f` got an HTTP error. |
| `The sync command finished without reporting a result.` | The command succeeded but never ran `slideworks-directory-sync`. | Check that your script pipes into it. |
| `The sync command ran for more than {n} minutes and was stopped.` | It hit the timeout. | Make the fetch faster or raise `SLIDEWORKS_DIRECTORY_SYNC_TIMEOUT_MINUTES`. |
| `The sync command couldn't be started.` | The server couldn't start `/bin/sh`. | Look at the server log. |
| `The server stopped during the sync.` | A restart or a deploy interrupted the run. | Nothing: the next run finishes the job. |

Some messages appear only on standard error:

- `Skipped {n} entries that aren't email addresses.`
- `Change {n} ({method}) got HTTP {status}.`
- `SlideWorks couldn't be reached, so this result wasn't recorded.` or `SlideWorks didn't record this result (HTTP {status}).` The exit code is 1.

When a sync changes nothing, SlideWorks keeps using the teams it already has, so someone who has just left a team keeps its access until a sync succeeds. A sync that stopped part way keeps the changes it had made by then, and that can include people and teams it removed.

## Teams and people

- A member doesn't need an account. Whoever signs in with that email address gets the team's access once their account is approved. Being on a team doesn't approve anyone.
- Any approved, signed-in person can search the teams and see the names and email addresses of the people on them.
- A team that is deleted stays on the things it was shared with and gives nobody access, until the owner removes it. If a team with the same id comes back, those shares work again.

## Where this differs from SCIM

The endpoints under `/scim/v2` follow SCIM 2.0 (RFC 7643 and 7644) closely enough for the sync, with these differences:

- A group member's `value` is an email address, not a User id. That is why a member needs no account.
- A `POST` to `/Groups` needs an `externalId`, and the `externalId` can't be changed. A `POST` with a deleted group's `externalId` brings that group back.
- A `PUT` to `/Groups/{id}` without `members` empties the group.
- Deleting a group keeps its record, so the group can come back.
- Filters are limited to `displayName eq` and `externalId eq` for groups, and `userName eq` for users.
- `DELETE` on a user answers 405. SlideWorks never deletes a person.
- `POST /scim/v2/SyncRuns` is SlideWorks' own. The sync uses it to report a result.

### People

`slideworks-directory-sync` sends teams only. If you also want to manage people, your script can call `/scim/v2/Users` on `$SLIDEWORKS_DIRECTORY_URL`, or on `http://127.0.0.1:$SLIDEWORKS_DIRECTORY_PORT/scim/v2` when you run it by hand. A `POST` creates an approved account, which the person's first Google sign-in with that address uses. A `displayName` without a space, such as `jordan.lee`, is stored and answered as `Jordan Lee`. One that is missing, an email address, over 100 characters or has control characters is ignored: a `POST` then names the person from their email in the same way, and an update leaves the stored name. `active: false` turns a person off, and `active: true` approves a waiting person or brings back one the directory turned off. It never brings back someone an admin rejected, and the only admin can't be turned off.

An admin who wants to keep out someone the directory turned off approves them and then revokes them.

## Turning it off

Remove `SLIDEWORKS_DIRECTORY_PORT` and `SLIDEWORKS_DIRECTORY_SYNC_COMMAND` and restart. If you remove the port and leave the command, the server refuses to start.

While it is off, nothing is synced and nobody gets in through a team. The teams and the shares are kept, and they work again when you turn it back on. People added by email aren't affected. People the directory turned off stay turned off.

## Who can change teams

The local port asks for no password. Anyone who can run a process in the container can change teams, and so who can open what has been shared with them. The same goes for anything else that shares the container's network, such as a sidecar in the same pod, or every process on the host if the container uses host networking.

So give shell access to the container only to people you would trust with that, never publish or proxy the port, and don't use host networking with the directory on. The port also refuses requests that look like they come from a web page.

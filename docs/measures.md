# Measures

Each Feature's Measure is a query you can run against a SlideWorks database. There is no admin screen for them. Copy the
query, open the database read-only, and bind the parameters.

```bash
sqlite3 -readonly /data/slide-works.db
```

## Look adoption (SW-2)

**What it counts:** the share of new decks that are on a built-in template and a built-in palette, with no chrome
override and no logo. A high share means the built-in looks are good enough to present as they are. The target is set
after two weeks of use.

**Where it reads from:**

- *New decks in the window* come from the activity log. Each deck has exactly one creation entry,
  `created the deck from the <template> template with the <palette> palette`, whether the deck was made in the app
  (`POST /api/decks`) or by an agent (`create_deck`). `At` on that entry is the creation time. A deck made like another
  deck carries `like "<title>" ` after `the deck`, and the pattern allows for it.
- *The look* is the deck's current row in `Decks`:
  - `Template` and `Palette` hold names, such as `workshop` and `ember`.
  - `ChromeJson` is null when the deck overrides none of the template's chrome. Resetting every key to the template's
    default stores null again.
  - `LogoImageId` is null when the deck has no logo.
  - The draft mark isn't an override and isn't counted.
- *Relooked* comes from the look entries in the activity log: a deck counts once if any `PUT /api/decks/{id}/look` or
  `set_look` call changed its template or palette, such as `changed the template to workshop and the palette to Ember`.
  Every call records an entry, including one that changes nothing, so this counts attempts, not net changes. It is
  context for the share, not part of it.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times such as `2026-11-16 00:00:00`.

Times are stored as integers in EF Core's `DateTimeOffsetToBinaryConverter` encoding:
`((ticks / 1000) << 11) | offset minutes`, and every time SlideWorks writes is UTC. The query converts the parameters
into that encoding, so you never compute it by hand.

**Keep in step:** the lists of built-in template and palette names below must match
`src/contracts/templates.json` and `src/contracts/palettes.json`. `LookAdoptionQueryTests` fails when they drift. A template or
palette that isn't built in, such as an uploaded one, never counts as adopted.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
),
created AS (
  SELECT DISTINCT a.DeckId
  FROM ActivityEntries a, bounds b
  WHERE a.Summary LIKE 'created the deck %from the % template with the % palette'
    AND a.At >= b.lo AND a.At < b.hi
),
relooked AS (
  SELECT DISTINCT a.DeckId
  FROM ActivityEntries a
  WHERE a.Summary LIKE 'changed %'
    AND (a.Summary LIKE '%the template to %' OR a.Summary LIKE '%the palette to %')
),
scored AS (
  SELECT CASE WHEN d.Template IN ('talk', 'workshop', 'update')
               AND d.Palette IN ('cobalt', 'ember', 'plum', 'midnight')
               AND d.ChromeJson IS NULL
               AND d.LogoImageId IS NULL
              THEN 1 ELSE 0 END AS adopted,
         CASE WHEN r.DeckId IS NULL THEN 0 ELSE 1 END AS relooked
  FROM created c
  JOIN Decks d ON d.Id = c.DeckId
  LEFT JOIN relooked r ON r.DeckId = c.DeckId
)
SELECT COUNT(*) AS new_decks,
       COALESCE(SUM(adopted), 0) AS adopted,
       ROUND(100.0 * SUM(adopted) / NULLIF(COUNT(*), 0), 1) AS adopted_pct,
       COALESCE(SUM(relooked), 0) AS relooked
FROM scored;
```

**Columns:** `new_decks` (created in the window), `adopted` (on a built-in look with no override), `adopted_pct` (the
Measure, as a percentage; null when no deck was created), and `relooked` (new decks whose template or palette was
changed after creation).

## Uploaded templates (SW-50)

**What it counts:** the share of new decks that use an uploaded template. A high share means people make decks on
templates they or a colleague uploaded, not only on the built-in ones. It is a separate Measure from Look adoption: the
SW-2 query is unchanged, and an uploaded template still never counts as adopted there.

**Where it reads from:**

- *New decks in the window* come from the activity log, as in Look adoption: each deck has exactly one creation entry,
  `created the deck from the <template> template with the <palette> palette`, and `At` on that entry is the creation
  time. A copy's entry also carries `like "<title>" ` after `the deck`, and the pattern allows for it.
- *The template* is the deck's current row in `Decks`. `Template` holds `tpl_<id>` for an uploaded template and a
  built-in's name, such as `workshop`, for a built-in. A deck counts as using an uploaded template when `Template`
  starts with `tpl_`. The activity text names the template by its label, never its id, so it cannot be used for this.
- Because the template is read from the row, not the creation entry, a deck made on a built-in and moved to an uploaded
  template later (`PUT /api/decks/{id}/look` or `set_look`) counts as using one, and a deck moved back to a built-in
  does not. This is how Look adoption reads the look too.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times such as `2026-11-16 00:00:00`. Times are
stored in the encoding described under Look adoption, and the query converts the parameters itself.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
),
created AS (
  SELECT DISTINCT a.DeckId
  FROM ActivityEntries a, bounds b
  WHERE a.Summary LIKE 'created the deck %from the % template with the % palette'
    AND a.At >= b.lo AND a.At < b.hi
),
scored AS (
  SELECT CASE WHEN substr(d.Template, 1, 4) = 'tpl_' THEN 1 ELSE 0 END AS on_uploaded
  FROM created c
  JOIN Decks d ON d.Id = c.DeckId
)
SELECT COUNT(*) AS new_decks,
       COALESCE(SUM(on_uploaded), 0) AS on_uploaded,
       ROUND(100.0 * SUM(on_uploaded) / NULLIF(COUNT(*), 0), 1) AS on_uploaded_pct
FROM scored;
```

**Columns:** `new_decks` (created in the window), `on_uploaded` (of those, on an uploaded template now), and
`on_uploaded_pct` (the Measure, as a percentage with one decimal; null when no deck was created).

## Audience join (SW-5)

Two queries, one for each Measure of the audience join: how many people a talk reached, and how quickly they joined once
the room could see the join slide. Both read from the audience sessions SlideWorks keeps for each Go live.

**Where it reads from:**

- `AudienceSessions` has one row for each time a deck went live. `StartedAt` is when Go live ran, and `PeakJoined` is the
  most distinct guests connected at once during that session. `JoinSlideFirstShownAt` is the first time the live
  presentation was on a `join` slide, and is null when it never was.
- `AudienceJoins` has one row for each guest in a session. `JoinedAt` is when the guest joined.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times such as `2026-11-16 00:00:00`. A session is in
the window when it started in it. Times are stored in the encoding described under Look adoption, and both queries
convert the parameters themselves.

### Peak joined per session

**Columns:** `session_id`, `deck_id`, `started_at` (UTC), and `peak_joined`, the Measure. Rows are newest session first.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
)
SELECT s.Id AS session_id,
       s.DeckId AS deck_id,
       datetime((s.StartedAt >> 11) / 10000 - 62135596800, 'unixepoch') AS started_at,
       s.PeakJoined AS peak_joined
FROM AudienceSessions s, bounds b
WHERE s.StartedAt >= b.lo AND s.StartedAt < b.hi
ORDER BY s.StartedAt DESC, s.Id;
```

### Seconds from the join slide to each join

A guest who joined in the lobby is recorded as joining when Go live ran, and a guest can join before the join slide is
first shown, so some joins come before the slide. The query counts those as 0 seconds (clamped, not excluded).

**Columns:** `session_id`, `deck_id`, `started_at` (UTC), `joins` (guests counted, including the clamped ones),
`before_slide` (how many of those joined before the join slide was first shown, and so count as 0), and `median_seconds`,
the Measure. A session whose join slide was never shown has no row. Rows are newest session first.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
),
gaps AS (
  SELECT j.SessionId AS session_id,
         s.DeckId AS deck_id,
         s.StartedAt AS started,
         MAX(0, ((j.JoinedAt >> 11) - (s.JoinSlideFirstShownAt >> 11)) / 10000.0) AS seconds,
         CASE WHEN j.JoinedAt <= s.JoinSlideFirstShownAt THEN 1 ELSE 0 END AS before_join
  FROM AudienceJoins j
  JOIN AudienceSessions s ON s.Id = j.SessionId, bounds b
  WHERE s.JoinSlideFirstShownAt IS NOT NULL
    AND s.StartedAt >= b.lo AND s.StartedAt < b.hi
),
ranked AS (
  SELECT session_id,
         deck_id,
         started,
         seconds,
         ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY seconds) AS rn,
         COUNT(*) OVER (PARTITION BY session_id) AS n,
         SUM(before_join) OVER (PARTITION BY session_id) AS before_slide
  FROM gaps
)
SELECT session_id,
       deck_id,
       datetime((started >> 11) / 10000 - 62135596800, 'unixepoch') AS started_at,
       n AS joins,
       before_slide,
       ROUND(AVG(seconds), 1) AS median_seconds
FROM ranked
WHERE rn IN ((n + 1) / 2, (n + 2) / 2)
GROUP BY session_id, deck_id, started, n, before_slide
ORDER BY started DESC, session_id;
```

Joins before the slide count as 0 s and pull the median toward 0, so for a room that mostly joined before the join slide
was shown, `median_seconds` says little about the join slide. Read it together with `before_slide`.

## Poll response rate (SW-6)

**What it counts:** for each closed round of a poll or of a question (scales, ranking, 100 points, a 2×2 grid, guess the
number or pin on image, which run on the same rows), the share of the guests in the room who answered. A high share means the
question was easy to answer and the room could see it. A low share on a round with many people joined means they didn't
get to it, or the poll wasn't worth answering.

**Where it reads from:**

- `PollRounds` has one row for each round of a poll or question slide in one audience session, one for each of the session's Q&A
  rounds (SW-9), one for each round of a quiz question (SW-11), and one for each round of a choice, rating or number quick poll (SW-619). `Kind` tells
  them apart: it is stored as the enum's name, `Slide`, `Qa`, `Quiz` or `Quick`. This measure is about poll and question slides, so the query keeps `Kind = 'Slide'` only; a Q&A
  round's `Final` counts upvotes, not answers, and a quiz has its own rounds. Quick polls are not counted here; they have [their own measure](#quick-polls-sw-619). A round is closed when `ClosedAt` is set and `OpenedAt` is set. In the same transaction, closing
  writes `JoinedAtClose`, the number of guests in the session's roster at that moment, and `Final`, a JSON snapshot of
  the result. `Final.answered` is how many guests had an answer in the round.
- A round with `ClosedAt` set and `OpenedAt` null is a draft that was discarded, never a round that ran, and has no
  `Final`. A round with `ClosedAt` null is still draft or open. The query leaves out both.
- `AudienceSessions` gives each round's session its deck.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times such as `2026-11-16 00:00:00`. A round is in
the window when it closed in it. Times are stored in the encoding described under Look adoption, and the query converts
the parameters itself.

**Rates over 1 and joined of 0:** guests can leave after answering, so `JoinedAtClose` can be smaller than
`Final.answered`. The query caps `rate` at 1, as the presenter's panel and strip and `get_poll_results` do, and keeps
`answered` and `joined` as they were stored, so a capped round can still be told apart. When `JoinedAtClose` is 0 or
null, `rate` is null, not 0, so a round nobody was in for doesn't pull an average down. `get_poll_results` returns 0 for the same round; the query returns NULL because an average over rounds should skip an empty room, not count it as a round nobody answered. The query never divides by zero.

**Columns:** `session_id`, `deck_id`, `slide_id`, `round_number`, `closed_at` (UTC), `answered`, `joined`, and `rate`, the
Measure, from 0 to 1. Rows are newest first.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
)
SELECT r.SessionId AS session_id,
       s.DeckId AS deck_id,
       r.SlideId AS slide_id,
       r.Number AS round_number,
       datetime((r.ClosedAt >> 11) / 10000 - 62135596800, 'unixepoch') AS closed_at,
       json_extract(r.Final, '$.answered') AS answered,
       r.JoinedAtClose AS joined,
       CASE WHEN COALESCE(r.JoinedAtClose, 0) = 0 THEN NULL
            ELSE MIN(1.0, json_extract(r.Final, '$.answered') * 1.0 / r.JoinedAtClose)
       END AS rate
FROM PollRounds r
JOIN AudienceSessions s ON s.Id = r.SessionId, bounds b
WHERE r.Kind = 'Slide'
  AND r.OpenedAt IS NOT NULL
  AND r.ClosedAt IS NOT NULL
  AND r.Final IS NOT NULL
  AND r.ClosedAt >= b.lo AND r.ClosedAt < b.hi
ORDER BY r.ClosedAt DESC, r.SessionId, r.Number;
```

**Keep in step:** the query reads these columns, so a change to them changes the query. From `PollRounds`: `Kind` (stored as
the enum's name, `Slide`, `Qa`, `Quiz` or `Quick`), `SessionId`, `SlideId`, `Number`, `OpenedAt`, `ClosedAt`, `JoinedAtClose` and `Final`
(JSON with an `answered` key). From `AudienceSessions`: `Id` and `DeckId`. `PollResponseRateQueryTests` runs this query as written and fails when they drift.

## Quiz answer rate (SW-11)

**What it counts:** the share of the guests in the room who answered a quiz question, beside the same share for polls. A
higher share for `quiz` than for `poll` means a timed quiz gets more of the room answering than a plain poll does.

**Where it reads from:**

- The rows of the Poll response rate above. `PollRounds` with `Kind = 'Quiz'` is one round of one quiz question, and closing
  writes its `JoinedAtClose` and `Final.answered` as it does for a poll's.
- `poll` is `Kind = 'Slide'`: polls and question slides, as in the Measure above.
- A quiz question that was run again counts once, by its last round that opened. Each time the whole quiz is played counts.
- A round nobody had joined has no rate and is left out.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as for the Poll response rate.

**Columns:** `kind` (`poll` or `quiz`), `sessions` (talks with such a round), `rounds`, and `share`, the Measure: the average
over those rounds of `answered` over `joined`, each capped at 1.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
)
SELECT CASE r.Kind WHEN 'Quiz' THEN 'quiz' ELSE 'poll' END AS kind,
       COUNT(DISTINCT r.SessionId) AS sessions,
       COUNT(*) AS rounds,
       ROUND(AVG(MIN(1.0, json_extract(r.Final, '$.answered') * 1.0 / r.JoinedAtClose)), 4) AS share
FROM PollRounds r, bounds b
WHERE r.Kind IN ('Slide', 'Quiz')
  AND r.OpenedAt IS NOT NULL
  AND r.ClosedAt IS NOT NULL
  AND r.Final IS NOT NULL
  AND r.JoinedAtClose > 0
  AND r.ClosedAt >= b.lo AND r.ClosedAt < b.hi
  AND (r.Kind = 'Slide' OR r.Number = (SELECT MAX(again.Number) FROM PollRounds again
                                      WHERE again.QuizRunId = r.QuizRunId AND again.Question = r.Question
                                        AND again.OpenedAt IS NOT NULL))
GROUP BY r.Kind
ORDER BY kind;
```

**Keep in step:** the query reads `Kind`, `SessionId`, `QuizRunId`, `Question`, `Number`, `OpenedAt`, `ClosedAt`,
`JoinedAtClose` and `Final` from `PollRounds`.

## Quick polls (SW-619)

**What it counts:** the share of ended talks with at least one kept quick poll, and the kept quick polls per talk. A quick
poll is kept when at least one of its closed rounds has an answer. For a word cloud or short text that means a stored
word or text, hidden or not. A high share means presenters do ask the room without
building a slide first.

**Where it reads from:** `AudienceSessions` has one row per talk, with `EndedAt` set once it has ended. `QuickPolls` has one
row per quick poll, with its talk in `SessionId`. The rounds of a choice, rating or number poll are in `PollRounds` under
its `PollId`. A word cloud or short text has no `PollId`: its rounds are in `OpenRounds`, under the `OpenResponses` row that
names it in `QuickPollId`, and what guests sent is in `OpenEntries`.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times. A talk is in the window when it ended in it.

**Columns:** `talks` (ended in the window), `talks_with_quick_poll`, `share` (from 0 to 1) and `polls_per_talk` (over all
those talks, with or without one). With no talk in the window, `share` and `polls_per_talk` are null.

SQLite:

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
),
talks AS (
  SELECT (SELECT COUNT(*) FROM "QuickPolls" q
          WHERE q."SessionId" = s."Id"
            AND (EXISTS (SELECT 1 FROM "PollRounds" r
                         WHERE r."PollId" = q."PollId" AND r."ClosedAt" IS NOT NULL
                           AND json_extract(r."Final", '$.answered') > 0)
              OR EXISTS (SELECT 1 FROM "OpenResponses" o
                         JOIN "OpenRounds" r ON r."OpenResponseId" = o."Id"
                         JOIN "OpenEntries" e ON e."RoundId" = r."Id"
                         WHERE o."QuickPollId" = q."Id" AND r."ClosedAt" IS NOT NULL))) AS kept
  FROM "AudienceSessions" s, bounds b
  WHERE s."EndedAt" >= b.lo AND s."EndedAt" < b.hi
)
SELECT COUNT(*) AS talks,
       COALESCE(SUM(CASE WHEN kept > 0 THEN 1 ELSE 0 END), 0) AS talks_with_quick_poll,
       ROUND(AVG(CASE WHEN kept > 0 THEN 1.0 ELSE 0.0 END), 4) AS share,
       ROUND(AVG(kept * 1.0), 2) AS polls_per_talk
FROM talks;
```

Postgres:

```sql
WITH bounds AS (
  SELECT CAST(@from AS timestamp) AT TIME ZONE 'UTC' AS lo,
         CAST(@to AS timestamp) AT TIME ZONE 'UTC' AS hi
),
talks AS (
  SELECT (SELECT COUNT(*) FROM "QuickPolls" q
          WHERE q."SessionId" = s."Id"
            AND (EXISTS (SELECT 1 FROM "PollRounds" r
                         WHERE r."PollId" = q."PollId" AND r."ClosedAt" IS NOT NULL
                           AND CAST(CAST(r."Final" AS json) ->> 'answered' AS integer) > 0)
              OR EXISTS (SELECT 1 FROM "OpenResponses" o
                         JOIN "OpenRounds" r ON r."OpenResponseId" = o."Id"
                         JOIN "OpenEntries" e ON e."RoundId" = r."Id"
                         WHERE o."QuickPollId" = q."Id" AND r."ClosedAt" IS NOT NULL))) AS kept
  FROM "AudienceSessions" s, bounds b
  WHERE s."EndedAt" >= b.lo AND s."EndedAt" < b.hi
)
SELECT COUNT(*) AS talks,
       COALESCE(SUM(CASE WHEN kept > 0 THEN 1 ELSE 0 END), 0) AS talks_with_quick_poll,
       ROUND(AVG(CASE WHEN kept > 0 THEN 1.0 ELSE 0.0 END), 4) AS share,
       ROUND(AVG(kept * 1.0), 2) AS polls_per_talk
FROM talks;
```

**Keep in step:** the queries read `Id` and `EndedAt` from `AudienceSessions`; `Id`, `SessionId` and `PollId` from
`QuickPolls`; `PollId`, `ClosedAt` and `Final` (JSON with an `answered` key) from `PollRounds`; `Id` and `QuickPollId` from
`OpenResponses`; `Id`, `OpenResponseId` and `ClosedAt` from `OpenRounds`; and `RoundId` from `OpenEntries`. `QuickPollMeasureTests` runs them as
written and fails when they drift.

## Q&A and reactions (SW-9)

Two queries, one for each Measure of Q&A and reactions: how many questions a talk drew, and how much of the room took part.
Both read from the audience sessions SlideWorks keeps for each Go live.

**Where it reads from:**

- `AudienceSessions` has one row for each time a deck went live, and `AudienceJoins` one row for each guest who joined it.
- `PollRounds` with `Kind = 'Qa'` is the session's Q&A round. Go live opens it unless questions are off for the deck, and turning questions on while live opens it then. With
  questions off there is no round. It is the only kind of round the questions live in.
- `Questions` has one row for each question asked, keyed by the round and a position. `GuestId` is the guest who asked.
  A question that is hidden, waiting for approval or answered is still a question asked, so the count includes them.
- `PollAnswers` on a Q&A round is one guest's upvotes: `Picks` is a JSON array of the positions they upvoted, and an empty
  array means they took every upvote back. A guest counts as having upvoted only when `Picks` is not empty.
- `ReactionGuests` has one row for each guest who tapped a reaction at all in the session. Never a row per tap.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times such as `2026-11-16 00:00:00`. A session is in
the window when it started in it. Times are stored in the encoding described under Look adoption, and both queries
convert the parameters themselves.

### Questions asked per session

**Columns:** `session_id`, `deck_id`, `started_at` (UTC) and `asked`, the Measure. A session with no questions has a row with
`asked` 0. Rows are newest session first.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
)
SELECT s.Id AS session_id,
       s.DeckId AS deck_id,
       datetime((s.StartedAt >> 11) / 10000 - 62135596800, 'unixepoch') AS started_at,
       COUNT(q.RoundId) AS asked
FROM AudienceSessions s
CROSS JOIN bounds b
LEFT JOIN PollRounds r ON r.SessionId = s.Id AND r.Kind = 'Qa'
LEFT JOIN Questions q ON q.RoundId = r.Id
WHERE s.StartedAt >= b.lo AND s.StartedAt < b.hi
GROUP BY s.Id
ORDER BY s.StartedAt DESC, s.Id;
```

### Share of joined guests who asked, upvoted or reacted

A guest counts once however many of the three they did, and only if they have a row in the session's `AudienceJoins`. A
`Question`, upvote or reaction from a guest who never joined is not counted.

**Columns:** `session_id`, `deck_id`, `started_at` (UTC), `joined` (guests who joined), `asked`, `upvoted` and `reacted` (how
many of them did each, so the three can add up to more than `took_part`), `took_part` (guests who did at least one) and
`share`, the Measure: `took_part` over `joined`, from 0 to 1. A session nobody joined has a row with `joined` 0 and `share` null. Rows are newest
session first.

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi
),
guests AS (
  SELECT s.Id AS session_id,
         s.DeckId AS deck_id,
         s.StartedAt AS started,
         j.GuestId AS guest_id,
         EXISTS (SELECT 1 FROM Questions q
                 JOIN PollRounds r ON r.Id = q.RoundId
                 WHERE r.SessionId = j.SessionId AND r.Kind = 'Qa' AND q.GuestId = j.GuestId) AS asked,
         EXISTS (SELECT 1 FROM PollAnswers a
                 JOIN PollRounds r ON r.Id = a.RoundId
                 WHERE r.SessionId = j.SessionId AND r.Kind = 'Qa' AND a.GuestId = j.GuestId
                   AND json_array_length(a.Picks) > 0) AS upvoted,
         EXISTS (SELECT 1 FROM ReactionGuests g
                 WHERE g.SessionId = j.SessionId AND g.GuestId = j.GuestId) AS reacted
  FROM AudienceSessions s
  CROSS JOIN bounds b
  LEFT JOIN AudienceJoins j ON j.SessionId = s.Id
  WHERE s.StartedAt >= b.lo AND s.StartedAt < b.hi
)
SELECT session_id,
       deck_id,
       datetime((started >> 11) / 10000 - 62135596800, 'unixepoch') AS started_at,
       COUNT(guest_id) AS joined,
       SUM(asked) AS asked,
       SUM(upvoted) AS upvoted,
       SUM(reacted) AS reacted,
       SUM(asked OR upvoted OR reacted) AS took_part,
       ROUND(1.0 * SUM(asked OR upvoted OR reacted) / NULLIF(COUNT(guest_id), 0), 4) AS share
FROM guests
GROUP BY session_id
ORDER BY started DESC, session_id;
```

**Keep in step:** the queries read these columns, so a change to them changes the queries. From `AudienceSessions`: `Id`,
`DeckId` and `StartedAt`. From `AudienceJoins`: `SessionId` and `GuestId`. From `PollRounds`: `Id`, `SessionId` and `Kind`
(stored as the enum's name, `Slide`, `Qa` or `Quiz`). From `Questions`: `RoundId` and `GuestId`. From `PollAnswers`: `RoundId`,
`GuestId` and `Picks`. From `ReactionGuests`: `SessionId` and `GuestId`. `QaMeasuresSqlTests` runs both queries as written
and fails when they drift.

## Playbook reads (SW-1405)

**What it counts:** `get_playbook` calls that read one playbook, per week, split into the caller's own playbooks and other
people's public ones. This Measure is read from Seq, not from the database: SlideWorks keeps no table of MCP tool calls and
no run record for a playbook (D4), so each read logs one structured event, `PlaybookRead`, with `PlaybookId`, `Source`
(`yours` or `public`) and, since SW-1430, `OthersPages`. Plan decision D21 amends D18's "MCP tool-call log", which does not
exist. A short name that matched more than one playbook answers candidates and logs nothing, because nothing was read. Logs
reach Seq only when `SLIDEWORKS_SEQ_URL` is set.

Run it in Seq's SQL view, with the time range set to the weeks you want. The query was checked against Seq on
2026-12-09:

```sql
select count(*) as reads, count(distinct(PlaybookId)) as playbooks
from stream
where EventId.Name = 'PlaybookRead'
group by time(7d), Source
order by time desc
```

**Keep in step:** the query reads the event name `PlaybookRead` and the `Source` and `PlaybookId` properties of the event
in `GetPlaybookTool.cs`. It filters on the event name, not the message template, so rewording the message does not break
it. `GetPlaybookToolTests` asserts the event's text and properties.

## Page reuse (SW-1430)

**What it measures (D12):** whether pages get reused across people. Two numbers, read weekly: how many public pages are
used in someone else's playbook, and how many `get_playbook` reads joined another person's page. The target is set after
two weeks of data.

### Public pages used in someone else's playbook

Counts each live public page once, when at least one live playbook owned by a different person has it as a part. A part
whose page is private or deleted doesn't count, and neither does a playbook the page's own owner wrote. Run it on the
database (both tiers; every name is double-quoted so Postgres doesn't fold it):

```sql
select count(distinct pg."Id") as pages, count(distinct pb."Id") as playbooks
from "PlaybookParts" pt
join "Pages" pg on pg."Id" = pt."PageId"
join "Playbooks" pb on pb."Id" = pt."PlaybookId"
where pg."Visibility" = 'Public'
  and pg."DeletedAt" is null
  and pb."DeletedAt" is null
  and pb."OwnerId" <> pg."OwnerId"
```

`PageMeasuresSqlTests` runs this query as written on both database tiers and fails when it drifts.

### Reads that joined another person's page

This half is read from Seq, as the Playbook reads Measure above is. Each `get_playbook` read logs `PlaybookRead` with
`PlaybookId`, `Source` and `OthersPages`: the number of joined, not missing, page parts whose page owner isn't the
playbook's owner. Run it in Seq's SQL view, with the time range set to the weeks you want:

```sql
select count(*) as reads, count(distinct(PlaybookId)) as playbooks
from stream
where EventId.Name = 'PlaybookRead' and OthersPages > 0
group by time(7d)
order by time desc
```

**Keep in step:** the SQL reads the tables `Pages`, `PlaybookParts` and `Playbooks` and their `Id`, `PageId`, `PlaybookId`,
`OwnerId`, `Visibility` and `DeletedAt` columns. The Seq query reads the event name `PlaybookRead` and the `OthersPages`
property in `GetPlaybookTool.cs`. `GetPlaybookToolTests` asserts the event's properties.

## Built-in backups (SW-154)

**What it counts:** finished backup runs per week on one instance, done and failed. Compare the instances that have a run
in a week with all the instances you know of.

**Where it reads from:** the `BackupRuns` table, which keeps every run. `State` is `Succeeded` or `Failed` once a run has
ended. Weeks start on Monday, in UTC.

SQLite (`StartedAt` is an integer):

```sql
select date((StartedAt >> 11) / 10000 - 62135596800, 'unixepoch', 'weekday 0', '-6 days') as week,
       sum(State = 'Succeeded') as done,
       sum(State = 'Failed') as failed
from BackupRuns
where State in ('Succeeded', 'Failed')
group by week
order by week desc
```

Postgres (the names are quoted so Postgres doesn't fold them):

```sql
select date_trunc('week', "StartedAt" at time zone 'UTC')::date as week,
       count(*) filter (where "State" = 'Succeeded') as done,
       count(*) filter (where "State" = 'Failed') as failed
from "BackupRuns"
where "State" in ('Succeeded', 'Failed')
group by week
order by week desc
```

**In Seq.** Each run that succeeds logs one line. This filter finds them:

```
@MessageTemplate = 'Backup run {RunId} succeeded: {Key}, {Bytes} bytes, {Copied} files copied, {Missing} missing'
```

In Seq's SQL view, per week:

```sql
select count(*) as done
from stream
where @MessageTemplate = 'Backup run {RunId} succeeded: {Key}, {Bytes} bytes, {Copied} files copied, {Missing} missing'
group by time(7d)
order by time desc
```

**Keep in step:** the SQL reads `BackupRuns` and its `State` and `StartedAt` columns. The Seq filter is the message in the
`ShipLean.Backups` package's `BackupJob`, so check it when that package is upgraded.

## Session results read (SW-12)

**What it counts:** the share of talks with answers whose results were read within 7 days of ending. A read is the first
one by anyone: the results page (also when the talk is only the one compared with), the CSV download or an agent's
`get_results`. The target is 50% by 28 February 2027.

**Where it reads from:**

- `AudienceSessions` has one row for each talk. `ResultsFirstReadAt` is set by the first read of an ended talk and stays
  null until then. It never says who read.
- A talk counts when a guest answered it, by the rule of the results page's talk list: a poll, question or quiz answer
  (`PollAnswers` on a round that isn't Q&A), a word or a text (`OpenEntries`, hidden or not), or a Q&A question that wasn't
  withdrawn and isn't only waiting for approval (a hidden one counts). An upvote isn't an answer.
- A talk that ended less than 7 days ago by the database's clock is left out, because it still has time to be read.

**Parameters:** `@from` (inclusive) and `@to` (exclusive), as UTC date-times. A talk is in the window when it ended in it.
Start `@from` no earlier than the day this version was deployed: there was no results page before it, so older talks count as unread.

**Columns:** `talks` (answered talks in the window), `read_in_week` and `share`, the Measure, from 0 to 1. A window with no
such talk gives no row.

SQLite:

```sql
WITH bounds AS (
  SELECT ((CAST(strftime('%s', @from) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS lo,
         ((CAST(strftime('%s', @to) AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS hi,
         ((CAST(strftime('%s', 'now', '-7 days') AS INTEGER) * 10000000 + 621355968000000000) / 1000) << 11 AS week_ago,
         (7 * 86400 * 10000000 / 1000) << 11 AS week
),
answered AS (
  SELECT CASE WHEN s."ResultsFirstReadAt" - s."EndedAt" <= b.week THEN 1 ELSE 0 END AS in_week
  FROM "AudienceSessions" s, bounds b
  WHERE s."EndedAt" >= b.lo AND s."EndedAt" < b.hi AND s."EndedAt" <= b.week_ago
    AND (EXISTS (SELECT 1 FROM "PollRounds" r
                 JOIN "PollAnswers" a ON a."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id" AND r."Kind" <> 'Qa')
      OR EXISTS (SELECT 1 FROM "OpenRounds" r
                 JOIN "OpenEntries" e ON e."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id")
      OR EXISTS (SELECT 1 FROM "PollRounds" r
                 JOIN "Questions" q ON q."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id" AND q."WithdrawnAt" IS NULL
                   AND (q."HiddenAt" IS NOT NULL OR q."State" <> 'Waiting')))
)
SELECT talks, read_in_week, ROUND(1.0 * read_in_week / talks, 4) AS share
FROM (SELECT COUNT(*) AS talks, COALESCE(SUM(in_week), 0) AS read_in_week FROM answered) AS totals
WHERE talks > 0;
```

Postgres:

```sql
WITH bounds AS (
  SELECT CAST(@from AS timestamp) AT TIME ZONE 'UTC' AS lo,
         CAST(@to AS timestamp) AT TIME ZONE 'UTC' AS hi
),
answered AS (
  SELECT CASE WHEN s."ResultsFirstReadAt" <= s."EndedAt" + INTERVAL '168 hours' THEN 1 ELSE 0 END AS in_week
  FROM "AudienceSessions" s, bounds b
  WHERE s."EndedAt" >= b.lo AND s."EndedAt" < b.hi AND s."EndedAt" <= now() - INTERVAL '168 hours'
    AND (EXISTS (SELECT 1 FROM "PollRounds" r
                 JOIN "PollAnswers" a ON a."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id" AND r."Kind" <> 'Qa')
      OR EXISTS (SELECT 1 FROM "OpenRounds" r
                 JOIN "OpenEntries" e ON e."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id")
      OR EXISTS (SELECT 1 FROM "PollRounds" r
                 JOIN "Questions" q ON q."RoundId" = r."Id"
                 WHERE r."SessionId" = s."Id" AND q."WithdrawnAt" IS NULL
                   AND (q."HiddenAt" IS NOT NULL OR q."State" <> 'Waiting')))
)
SELECT talks, read_in_week, ROUND(1.0 * read_in_week / talks, 4) AS share
FROM (SELECT COUNT(*) AS talks, COALESCE(SUM(in_week), 0) AS read_in_week FROM answered) AS totals
WHERE talks > 0;
```

**Keep in step:** the queries read `Id`, `EndedAt` and `ResultsFirstReadAt` from `AudienceSessions`; `Id`, `SessionId` and
`Kind` from `PollRounds`; `RoundId` from `PollAnswers`; `Id` and `SessionId` from `OpenRounds`; `RoundId` from
`OpenEntries`; and `RoundId`, `State`, `HiddenAt` and `WithdrawnAt` from `Questions`. `ResultsReadQueryTests` runs them as
written and fails when they drift. The rule for an answered talk is also in `TalkListReader`.

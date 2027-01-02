# Who can call a deck feature

A new rule about who may do something with a deck answers every row below, in the contract and in its tests. A row you
can't answer is a question for the owner of the Feature. Don't settle it in code.

The rows come from `Features/Sharing/DeckAccess.cs` and `Features/Accounts/UserAccess.cs`. The last column is one rule
as built, commenting on a slide (`CanCommentAsync`). Viewing and editing answer some rows differently.

| Caller | May they comment? |
|---|---|
| The deck's owner | Yes |
| The owner of the deck's parent | Yes |
| Named on the deck with write access | Yes |
| Named on the deck with read access | Yes |
| Named through a team | Yes, the same as by name |
| Named on the deck's parent, or through a team there (parent not private) | Yes, even when the deck itself is private |
| Named, but the deck is private and no parent lets them in | No |
| Signed in with only the link | No |
| Not signed in (a rejected person gets no session, so counts here) | No |
| Signed in and waiting for approval | No, though they may watch a deck they are named on |
| An agent working for someone who can edit | Not as a commenter. It reads approved comments and answers through its own tools. |

Test the "waiting for approval" row over HTTP with `TestUser.NewPending()`. A unit test of the access method alone can
pin the wrong answer.

## A deck's files

Adding, changing, removing and downloading a deck's files (`/api/decks/{id}/files`) all need edit access. A caller who
can't view the deck gets 404, and one who can view but not edit it gets 403 `not_editor`.

| Caller | May they use the deck's files? |
|---|---|
| The deck's owner | Yes |
| The owner of the deck's parent | Yes |
| Named on the deck with write access | Yes, unless the deck is private |
| Named on the deck with read access | No, 403 |
| Named through a team | The same as by name, with the team's access |
| Named on the deck's parent, or through a team there (parent not private) | With write access yes, even when the deck itself is private. With read access no, 403 |
| Named, but the deck is private and no parent lets them in | No, 404 |
| Signed in with only the link | No, 403 |
| Not signed in | No, 401 |
| Signed in and waiting for approval | No, the same refusal as the deck page |
| An agent working for someone who can edit | Not on these routes. The file tools follow the same rule as its person |

## A talk's results

The results routes (`/api/decks/{id}/results`: the list, a talk, its typed answers and its CSV) are for people who can
present the deck. The `get_results` tool reads the same for an agent, and follows `get_poll_results`: it needs edit
access. Nothing either gives says who sent an answer. A talk that isn't the deck's is 404 `Talk not found`.

| Caller | May they read on the page, its answers and its CSV? | Through `get_results`? |
|---|---|---|
| The deck's owner | Yes | Through their agent, yes |
| The owner of the deck's parent | Yes | Through their agent, yes |
| Named on the deck or its parent, or through a team, with write access | Yes, where `CanPresentAsync` says so | Yes, where `CanEditAsync` says so |
| Named with read access only | No, 403 | No, 404 |
| Signed in with only the link | No, 403 | No, 404 |
| Can't view the deck, or the deck is deleted | No, 404 | No, 404 |
| Signed in and waiting for approval | No, 403 `pending_approval`, as every signed-in route | No token |
| Not signed in, or a guest | No, 401 | No, 401 |

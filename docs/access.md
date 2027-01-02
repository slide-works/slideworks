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

### What a guest gets

Guests aren't signed in. The join code finds the deck, and the phone's own cookies (`sw_guest` and `sw_files_<code>`)
say who has been in the room. `Features/DeckFiles/Room/RoomFiles.cs` says which files a session has, and every list and
download asks it again.

| Guest | Do they get a file? |
|---|---|
| In the live session: a file for the audience that goes with no slide, or was handed out in this session | Yes |
| In the live session: a presenters-only file, a removed one, or one not handed out yet | No, 404 |
| Has the code but never joined | No: the list is empty and a download is 404 |
| Joined an earlier session, with a new one open that they haven't joined | No, until they join it |
| No session open, and they were in an earlier one | The files of the latest session they were in, through the seventh day (UTC) after it ended |
| After that | No |
| The deck is in Trash | No: the code finds nothing, and a link is 404 |
| Holds a download link the app made (`/api/join/downloads/<token>`) | That one file for 10 minutes, on any device, while the guest it was made for still gets it in that session |

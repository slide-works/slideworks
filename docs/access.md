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

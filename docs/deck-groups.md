# Folders, parent decks and pins

The Decks page has three ways to keep decks together. None of them is shown in the phone app, which lists decks flat.

On this page, you have a parent when it is yours, or shared with you by name or through a team. A link to it doesn't count, even though you can open it with one.

| What | What it does | Who sees it |
|---|---|---|
| Folder | Files decks by topic. A deck is in one folder or none | Only you |
| Parent deck | Holds other decks, one level deep, such as the talks in a series | Everyone who has the parent. It changes who can open the decks inside |
| Pin | Keeps a deck at the top of the page | Only you |

## Folders and pins

You can file and pin your own decks and decks shared with you by name, through a team or through a parent you own. Holding a link to a deck isn't enough. Filing or pinning changes nothing for anyone else, adds nothing to the deck's activity and emails nobody.

- A folder name can be up to 60 characters. You can have up to 100 folders, and no two with the same name, ignoring case.
- Deleting a folder keeps its decks. They are then in no folder.
- You can pin a deck inside a parent you have.
- A deck inside a parent you have is in the parent's folder and can't be filed by itself. If you have the deck but not its parent, you file the deck itself.
- A pinned deck inside a parent is listed at the top and stays in its parent too.

## Parent decks

A parent can hold decks that belong to different people.

- To put a deck inside another, the deck must be yours and you need **Can edit** on the parent.
- A deck that holds others can't go inside one, and a deck that is inside one can't hold others.
- To take a deck out, you must own the deck or the parent. An owner who takes out someone else's deck can't put it back.

Moving a deck isn't an edit: it adds no activity entry and emails nobody. When a move opens the deck to more people, the page says so and offers **Undo**.

A parent is drawn with its decks where the parent is. Your deck inside someone else's parent shows under **Shared with you**.

## Who can open a deck inside a parent

Whoever can open the parent can open every deck inside, with the same access. The deck's own sharing still counts, so a deck inside can also be shared alone. A person gets the higher of the two. The parent gains nothing from a deck inside it, and neither do the other decks in it.

| Parent \ the deck's own | Private | Named people | Anyone with the link |
|---|---|---|---|
| Private | No one more | The deck's list | Anyone views; the deck's list can have Can edit |
| Named people | The parent's list | Both lists | Anyone views; Can edit from either list |
| Anyone with the link | Anyone views; Can edit from the parent's list | Anyone views; Can edit from either list | Anyone views; Can edit from either list |

A list counts only while its own deck isn't Private. The deck's owner can always open and edit it. So can the parent's owner, even when the parent is Private.

**Can edit** covers the title, parts and slides, and presenting. Only the deck's owner can share it, put it inside a parent, delete it or restore it. A parent doesn't give these to anyone, its own owner included.

Sharing a parent covers the decks inside, whoever owns them. Only the parent gets the activity entry and the emails.

## Keeping a parent private

Nothing tells a person who can open only a deck inside that there is a parent: no title, id, count, activity entry, error or event. They see the deck's own level and counts. The one difference is that a deck anyone with the link can open says so, even when that comes from the parent.

The deck's owner is the exception. If the parent's owner stops sharing the parent with them by name or through a team, the Decks page still says their deck is inside a deck that is no longer shared with them, without its title, so they can take it out.

## Deleting and restoring

Deleting a parent:

- moves the owner's decks inside to Trash with it. The person confirms that list first, and if it has changed nothing is deleted.
- takes other people's decks out. They aren't deleted, and they keep their own sharing.
- is refused while the parent, or one of the owner's decks inside, is being presented.

Trash lists the parent once, with the titles that went with it. Restoring the parent brings back exactly those decks, with their sharing. A deck that went with its parent can't be restored alone, and decks that were taken out don't go back in.

A deck deleted by itself from inside a parent is restored into it, if the parent isn't deleted or inside another deck and the owner can still edit it. Otherwise it comes back outside.

## What agents can do

| Tool | With groups |
|---|---|
| `list_decks` | Lists your decks and those shared with you, view-only ones too (`access` `read`). Gives your `folders`, and each deck's `folder`, `pinned`, `parent` and `hidden_parent` |
| `get_deck` | Gives `folder`, `pinned`, `parent` and `hidden_parent`. It still needs edit access |
| `create_folder`, `rename_folder` | Make or rename one of your folders |
| `delete_folder` | Deletes a folder and keeps its decks. Needs `confirmed` |
| `move_to_folder` | Files a deck, or takes it out of its folder with `none` |
| `pin_deck` | Pins or unpins a deck |
| `set_parent` | Puts a deck inside another, or takes it out with `none`. When the move opened the deck to more people, `now_shared_with` gives the parent's level and how many people and teams it is open to, never their names |
| `set_sharing` | On a parent, covers the decks inside. `decksInside` counts them. For a deck inside a parent, `inside` says what the parent opens it to. It is `null` when the parent opens the deck to nobody, and its `title` is `null` when the parent is hidden from you |
| `delete_deck` | Needs `confirmed`. For a parent, takes `inside`: the ids of your own decks in it. Answers `decks_inside` and `decks_moved_out` |
| `list_deleted_decks` | Lists a parent once, with the titles that went with it in `decksInside` |
| `restore_deck` | Needs `confirmed`. Restores a parent with those decks and answers how many in `decks_inside` |

`parent` is given only when you have the parent too. `hidden_parent` is true only for your own deck inside a parent that is no longer shared with you by name or through a team. You may still be able to open that parent with its link.

## In the code

| Where (under `src/SlideWorks.WebApi/`) | What |
|---|---|
| `Features/Sharing/Sources/`, `Features/Sharing/DeckAccess.cs` | Who can open a deck. `IDeckSources` is the deck and its parent; access is the highest either gives |
| `Features/Decks/Families/` | Putting a deck inside a parent and taking it out (`PUT /api/decks/{id}/parent`) |
| `Features/Decks/DeckDeletion.cs`, `DeckRecovery.cs` | Deleting and restoring a parent |
| `Features/Decks/Folders/` | Folders and pins (`/api/folders`, `PUT /api/decks/{id}/folder` and `/pin`) |
| `Features/Decks/DeckQueries.cs` | What each caller is told of a parent |

The page's grouping is in `src/SlideWorks.Client/src/pages/decks/arrange.ts`. A write that changes which decks are inside a parent holds the lock `deck:{parent id}`. The one exception is deleting a deck that holds none from inside a parent, which locks only that deck. Two tests in `src/SlideWorks.WebApi.Tests/Guards/` hold the rules: `DeckAccessGuardTests` (who may read a deck's sharing) and `DeckFamilyGuardTests` (who may write `ParentId` and `DeletedWithId`).

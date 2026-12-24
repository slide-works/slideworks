# Pages and playbooks

A page is a reusable prompt that can produce one or more slides. A playbook pulls pages and its own text together and points at a template, so an agent can build the same kind of deck again. A template is the look and the allowed layouts, and a deck is the result.

You write both under **Playbooks** in the app, or ask a connected agent to save one. You run a playbook by asking your agent, for example "use the sprint-review playbook to build the deck for Sprint 10".

## Who can see and edit

A new playbook or page is private. Its owner changes that with **Share** in the editor, choosing one of three levels.

| Level | Who can open it |
|---|---|
| **Private** | The owner, and agents signed in as the owner. |
| **Public** | Everyone signed in. They can find it, use it and duplicate it. |
| **Only people and teams below** | The people and teams on the list, each signing in with their own email. |

Without a [team directory](directory-sync.md), the third level reads **Only people below** and you add people by email.

Each person or team on the list gets **Can view** or **Can edit**. With Can view you can read it, duplicate it and use it: run a playbook, or put a page in your own playbook. Can edit also lets you change and save it, and use your own agent to do that. If you're on the list more than once, say by email and through a team, you get the higher of the two. The list also counts while the item is public, so someone on it with Can edit can edit. While it's private the list is kept but gives nobody access.

Only the owner can share it, change its level or delete it. The list is changed in the app; an agent can't add people or teams to it.

To add a person, type their full email. A person you add is emailed when you save. To add a team, type part of its name and pick it. Teams aren't emailed, so send them the link from **Copy link**. What's shared with you is listed under **Shared with you**.

A team share follows the team. Someone who joins gets in, and someone who leaves loses that access on their next request. If the team is removed from the directory, or the directory is turned off, that share stops giving anyone access.

### Letting everyone edit a public playbook

Under **Public**, a playbook has a second choice, **Everyone signed in**: **Can view** (the default) or **Can edit**. With Can edit, anyone signed in can change the playbook, and what they save is used the next time anyone runs it. There are no old versions to go back to, so duplicate it first if you want to keep a copy. Pages don't have this choice, because one page can be part of many people's playbooks.

### Pages inside a playbook

Sharing a playbook doesn't share the pages in it. Someone who can't open one of them gets the playbook without that part: they see that a part is missing and who owns the page, but not the page's name, and their agent skips it. Share the page with them too and the part comes back. If they have Can edit, saving the playbook keeps the part they can't open.

A public playbook can only use public pages. When you make one public and it uses private pages of yours, SlideWorks asks to **Make both public**. If you take a page off **Public**, your public playbooks that use it become private, and other people's playbooks lose that part unless the page is still shared with them. The editor tells you both before it saves.

## Starting out

A new playbook offers **Make a page instead**, for when you only need one reusable prompt. It takes the name, short name, purpose and text you have typed to a new page. Nothing is saved until you save the page.

**Browse templates…** on a playbook shows each template before you pick it. A playbook with no template uses the default one, and the app says which that is.

If something is missing when you press **Save**, the form names the fields and nothing is sent.

## Previewing a page

**Preview** on a page gives you a message to paste into your own agent. Pick a template first; the default is already picked. No deck is made. By default the agent draws the slides on your computer and saves the pictures and an `index.html` in `slideworks-previews/<short-name>/`, where they stay until the next preview of that page. On a server with [server previews](self-hosting.md#server-previews) on, SlideWorks draws them instead and your agent gives you a link that only you can open, for 24 hours. [previews.md](previews.md) has the details.

If the page has text you haven't saved, the message includes it. Files you haven't saved aren't part of the preview.

## Files on a page

A page can bring up to 10 files of any type, up to 10 MB each, such as a script or a CSV. Add, replace and remove them on the page editor. A change reaches other people when you press **Save**, together with the text. Earlier versions aren't kept.

An agent that runs a playbook gets the list of files its pages bring, reads each with `get_page_file` and saves it beside its work. SlideWorks doesn't ask before an agent runs one; your agent's own permission settings decide that.

Anyone who can open a page can download its files, and their agents may run them. Check the files for passwords and keys before you share the page or make it public.

## Pictures of charts and code

The `code` layout holds code and the `chart` layout most charts (a highlighted series, a comparison line, stacked columns); `bars` compares a few named things. When they can't show it, or the template doesn't allow them, the agent calls `image_guide`. It returns which of 14 picture kinds answers the question, the rules, the size of each image slot and, with a `kind`, that kind's data fields and the `draw.mjs` script. The agent writes a small JSON file, runs the script on its own computer, looks at the PNG, uploads it with `upload_images` and puts it in an image slot, so pictures look alike whoever makes them. With server previews on, the agent sends the data to SlideWorks, which draws the picture. No script is needed, and only screenshots are uploaded.

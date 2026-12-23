# Pages and playbooks

A page is a reusable prompt that can produce one or more slides. A playbook pulls pages and its own text together and points at a template, so an agent can build the same kind of deck again. A template is the look and the allowed layouts, and a deck is the result.

You write both under **Playbooks** in the app, or ask a connected agent to save one. You run a playbook by asking your agent, for example "use the sprint-review playbook to build the deck for Sprint 10".

## Starting out

A new playbook offers **Make a page instead**, for when you only need one reusable prompt. It takes the name, short name, purpose and text you have typed to a new page. Nothing is saved until you save the page.

**Browse templates…** on a playbook shows each template before you pick it. A playbook with no template uses the default one, and the app says which that is.

If something is missing when you press **Save**, the form names the fields and nothing is sent.

## Previewing a page

**Preview** on a page gives you a message to paste into your own agent. Pick a template first; the default is already picked. The agent draws the slides on your computer and saves the pictures and an `index.html` in `slideworks-previews/<short-name>/`. No deck is made. The pictures stay there until the next preview of that page. [previews.md](previews.md) has the details.

If the page has text you haven't saved, the message includes it. Files you haven't saved aren't part of the preview.

## Files on a page

A page can bring up to 10 files of any type, up to 10 MB each, such as a script or a CSV. Add, replace and remove them on the page editor. A change reaches other people when you press **Save**, together with the text. Earlier versions aren't kept.

An agent that runs a playbook gets the list of files its pages bring, reads each with `get_page_file` and saves it beside its work. SlideWorks doesn't ask before an agent runs one; your agent's own permission settings decide that.

If you make a page public, other signed-in people can download its files and their agents may run them. Check them for passwords and keys first.

## Pictures of charts and code

The `chart` and `bars` layouts draw most charts. For a chart they can't draw, or a code sample, the agent calls `image_guide`, which tells it what size to make the picture, which colours to use and how to draw it, so pictures look alike whoever makes them.

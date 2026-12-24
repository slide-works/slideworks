using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// update_playbook: someone who can edit changes the fields given; the rest stay.
[McpServerToolType]
public sealed class UpdatePlaybookTool
{
    [McpServerTool(Name = "update_playbook")]
    [Description("Change a playbook you can edit: your own, one shared with you with Can edit, or a public one its owner lets everyone edit. Anyone else duplicates it in the app. Only the owner deletes it, shares it or changes who sees it. Give only the fields that change. inputs replaces the whole list, parts replaces the whole list of parts (leave it out to keep them), and template set to an empty string clears the template while leaving it out keeps it. Pass revision (from get_playbook or your last result) to refuse the change if the playbook changed meanwhile: a stale revision is refused and changes nothing; leave it out to build on the current one. Returns the new revision and url.")]
    public Task<CallToolResult> UpdatePlaybook(
        IPlaybooks playbooks,
        IPageQueries pages,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The playbook's `pbk_…` id, or its short name as list_playbooks gives it. A short name that matches more than one playbook is refused with the candidates: ask the person which one.")] string playbook,
        [Description("The new name.")] string? name = null,
        [Description("The new short name.")] string? shortName = null,
        [Description("The new one-line purpose.")] string? purpose = null,
        [Description("The playbook's new own text, in Markdown. Its pages are in parts.")] string? prompt = null,
        [Description("The new inputs, replacing the whole list.")] IReadOnlyList<PlaybookInput>? inputs = null,
        [Description("The new template (`tpl_…` id or built-in name), or an empty string for none.")] string? template = null,
        [Description("The revision you last read. A different one is refused as stale and changes nothing. Leave it out to use the current one.")] long? revision = null,
        [Description("The prompt's parts, in order, each a `pg_…` page id, a page's short name, or \"prompt\" for this playbook's own text, up to 20. A page's text is joined into the prompt each time the playbook is read. A page you can't see is refused when you add it; a part already there that you can't open stays if you pass its page id back. A public playbook takes only public pages. Leave out to keep the parts as they are.")] IReadOnlyList<string>? parts = null,
        [Description("For the playbook's owner: set true only after the person agrees to make their private pages public. A playbook that is or becomes public can't use a private page; the refusal says which, and this makes your own private pages public in the same save.")] bool makePagesPublic = false)
        => McpToolErrors.Run(async () =>
        {
            var id = await PlaybookTarget.IdAsync(playbooks, actor, playbook);
            var writes = await PlaybookPartsArgument.ToWritesAsync(pages, actor, parts, "update_playbook");
            var updated = await PlaybookPartsArgument.WriteAsync(() => playbooks.UpdateAsync(actor, id, new PlaybookPatch(name, shortName, purpose, prompt, inputs, template, writes, makePagesPublic), revision));
            return new PlaybookWriteResult(updated.Id, updated.Revision, PlaybookUrls.Editor(urls, updated.Id));
        });
}

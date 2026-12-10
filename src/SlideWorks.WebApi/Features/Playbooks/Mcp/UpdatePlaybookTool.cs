using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// update_playbook: the owner changes the fields given; the rest stay.
[McpServerToolType]
public sealed class UpdatePlaybookTool
{
    [McpServerTool(Name = "update_playbook")]
    [Description("Change a playbook you own; only the owner can, so someone it was shared with should duplicate it in the app instead. Give only the fields that change. inputs replaces the whole list, and template set to an empty string clears the template while leaving it out keeps it. Pass revision (from get_playbook or your last result) to refuse the change if the playbook changed meanwhile: a stale revision is refused and changes nothing; leave it out to build on the current one. Returns the new revision and url.")]
    public Task<CallToolResult> UpdatePlaybook(
        IPlaybooks playbooks,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The playbook's `pbk_…` id, or its short name as list_playbooks gives it. A short name that matches more than one playbook is refused with the candidates: ask the person which one.")] string playbook,
        [Description("The new name.")] string? name = null,
        [Description("The new short name.")] string? shortName = null,
        [Description("The new one-line purpose.")] string? purpose = null,
        [Description("The new prompt, in Markdown.")] string? prompt = null,
        [Description("The new inputs, replacing the whole list.")] IReadOnlyList<PlaybookInput>? inputs = null,
        [Description("The new template (`tpl_…` id or built-in name), or an empty string for none.")] string? template = null,
        [Description("The revision you last read. A different one is refused as stale and changes nothing. Leave it out to use the current one.")] long? revision = null)
        => McpToolErrors.Run(async () =>
        {
            var id = await PlaybookTarget.IdAsync(playbooks, actor, playbook);
            var updated = await playbooks.UpdateAsync(actor, id, new PlaybookPatch(name, shortName, purpose, prompt, inputs, template), revision);
            return new PlaybookWriteResult(updated.Id, updated.Revision, PlaybookUrls.Editor(urls, updated.Id));
        });
}

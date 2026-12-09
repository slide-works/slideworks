using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// create_playbook: a new Private playbook owned by the caller.
[McpServerToolType]
public sealed class CreatePlaybookTool
{
    [McpServerTool(Name = "create_playbook")]
    [Description("Save a new playbook: a procedure for building one kind of deck, which you or other agents run later with get_playbook. It starts Private, and the person shares it in the app. Offer this when the person says 'save how we built this as a playbook'. The prompt says in plain text where the data comes from and how the slides go, and names the inputs it needs by name. Returns the playbook's id, revision and the editor url to give the person.")]
    public Task<CallToolResult> CreatePlaybook(
        IPlaybooks playbooks,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The playbook's name, as people see it, such as 'Sprint review'.")] string name,
        [Description("A short name unique among your playbooks: lowercase letters, digits and hyphens, such as 'sprint-review'. Agents ask for the playbook by it.")] string shortName,
        [Description("One line on what the playbook builds, and for whom.")] string purpose,
        [Description("The procedure, in Markdown: where the data comes from, how the slides go. Up to 50,000 characters.")] string prompt,
        [Description("The extra information the agent asks the person for before it starts, up to 25: name, description, whether it is required, and an example. Text only. Pass an empty list for none.")] IReadOnlyList<PlaybookInput> inputs,
        [Description("The template the decks are built on: a `tpl_…` id or a built-in name. Leave out for the default template.")] string? template = null)
        => McpToolErrors.Run(async () =>
        {
            var created = await playbooks.CreateAsync(actor, new PlaybookWrite(name, shortName, purpose, template, prompt, inputs));
            return new PlaybookWriteResult(created.Id, created.Revision, PlaybookUrls.Editor(urls, created.Id));
        });
}

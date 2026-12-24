using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// create_playbook: a new Private playbook owned by the caller.
[McpServerToolType]
public sealed class CreatePlaybookTool
{
    [McpServerTool(Name = "create_playbook")]
    [Description("Save a new playbook: it pulls pages and its own text together and points at a template, to build one kind of deck. You or other agents run it later with get_playbook. If the person only needs one reusable prompt, use create_page instead. It starts Private, and the person shares it or makes it public in the app. Offer this when the person says 'save how we built this as a playbook'. The prompt says in plain text where the data comes from and how the slides go, and names the inputs it needs by name. Returns the playbook's id, revision and the editor url to give the person.")]
    public Task<CallToolResult> CreatePlaybook(
        IPlaybooks playbooks,
        IPageQueries pages,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The playbook's name, as people see it, such as 'Sprint review'.")] string name,
        [Description("A short name unique among your playbooks: lowercase letters, digits and hyphens, such as 'sprint-review'. Agents ask for the playbook by it.")] string shortName,
        [Description("One line on what the playbook builds, and for whom.")] string purpose,
        [Description("The playbook's own text, in Markdown: where the data comes from, how the slides go. Up to 50,000 characters. May be empty when parts has a page.")] string prompt,
        [Description("The extra information the agent asks the person for before it starts, up to 25: name, description, whether it is required, and an example. Text only. Pass an empty list for none.")] IReadOnlyList<PlaybookInput> inputs,
        [Description("The template the decks are built on: a `tpl_…` id or a built-in name. Leave out for the default template.")] string? template = null,
        [Description("The prompt's parts, in order, each a `pg_…` page id, a page's short name, or \"prompt\" for this playbook's own text, up to 20. A page's text is joined into the prompt each time the playbook is read. A page you can't see is refused. Leave out to use the prompt alone.")] IReadOnlyList<string>? parts = null,
        [Description("Set true only after the person agrees to make your private pages public. A playbook that is or becomes public can't use a private page; the refusal says which, and this makes your own private pages public in the same save.")] bool makePagesPublic = false)
        => McpToolErrors.Run(async () =>
        {
            var writes = await PlaybookPartsArgument.ToWritesAsync(pages, actor, parts, "create_playbook");
            var created = await PlaybookPartsArgument.WriteAsync(() => playbooks.CreateAsync(actor, new PlaybookWrite(name, shortName, purpose, template, prompt, inputs, writes, makePagesPublic)));
            return new PlaybookWriteResult(created.Id, created.Revision, PlaybookUrls.Editor(urls, created.Id));
        });
}

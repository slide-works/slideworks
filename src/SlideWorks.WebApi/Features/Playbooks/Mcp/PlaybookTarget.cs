using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The playbook an update or delete tool call names: its `pbk_…` id or its short name (D17), resolved as get_playbook does.
// A short name that matches more than one playbook is refused with the candidates, so the agent asks the person.
public static class PlaybookTarget
{
    public static async Task<string> IdAsync(IPlaybooks playbooks, ICurrentActor actor, string idOrShortName)
    {
        var resolution = await playbooks.ResolveAsync(actor, idOrShortName);
        if (resolution.Playbook is { } view)
        {
            return view.Id;
        }

        var found = resolution.Candidates
            ?? throw new InvalidOperationException("IPlaybooks.ResolveAsync answered neither a Playbook nor Candidates; exactly one of them must be set.");
        var names = string.Join("\n", found.Select(c => $"- {c.Id}: {c.Name}" + (c.Owner == null ? " (yours)" : $" (shared by {c.Owner})")));
        throw new BadRequestException($"More than one playbook is called '{idOrShortName}'. Ask the person which one they mean, then call again with its id.\n\n{names}");
    }
}

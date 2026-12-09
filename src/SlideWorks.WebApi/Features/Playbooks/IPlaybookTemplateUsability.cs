using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// The one rule for whether a person can use a playbook's template (SW-1405 C2). It equals what Templates.ListForAsync
// accepts, so what it says usable is what create_deck takes.
public interface IPlaybookTemplateUsability
{
    // Null when the playbook names no template.
    Task<TemplateUsability?> ForActorAsync(ICurrentActor actor, string? templateRef, CancellationToken ct);

    Task<bool> CanUseAsync(string email, Guid? userId, string templateRef, CancellationToken ct);
}

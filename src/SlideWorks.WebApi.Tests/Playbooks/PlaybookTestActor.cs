using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Playbooks;

// A caller for the playbook services: a person on the web, or an agent acting for its presenter.
public sealed record PlaybookTestActor(Guid? PresenterId, string? Email, bool Agent = false) : ICurrentActor
{
    public bool IsSignedIn => PresenterId != null;

    public string? Name => Agent ? "Claude" : "Test person";

    public ActorKind Kind => Agent ? ActorKind.Agent : ActorKind.Person;

    public ActorVia Via => Agent ? ActorVia.Mcp : ActorVia.Web;

    public UserAccess? Access => IsSignedIn ? UserAccess.Approved : null;

    public bool IsAdmin => false;
}

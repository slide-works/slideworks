using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

// The agent of one person, for the calls a tool would make: there is no route that opens a preview.
public sealed class PreviewActor(Guid presenterId) : ICurrentActor
{
    public bool IsSignedIn => true;
    public Guid? PresenterId => presenterId;
    public string? Email => null;
    public string? Name => "Claude";
    public ActorKind Kind => ActorKind.Agent;
    public ActorVia Via => ActorVia.Mcp;
    public UserAccess? Access => UserAccess.Approved;
    public bool IsAdmin => false;
}

using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Who a write is recorded as: on the activity entry, and on the version row. UserId is the person, or for an agent the
// person it acts for.
public sealed record DeckFileActor(string Name, ActorKind Kind, ActorVia Via, Guid? UserId)
{
    public static DeckFileActor From(ICurrentActor actor) => new(actor.Name ?? "", actor.Kind, actor.Via, actor.PresenterId);
}

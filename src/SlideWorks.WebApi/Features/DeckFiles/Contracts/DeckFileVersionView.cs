using SlideWorks.WebApi.Infrastructure.Identity;
namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// One version of a file. Actor, ActorKind and AtLabel mean what they mean in ActivityRow. IsMe is true when the viewer did
// it or their agent did it for them. InUse marks the version a download gives.
// Actor is the raw name, such as Claude: the screen words "You" and "Claude, for you" from Actor, ActorKind and IsMe.
public sealed record DeckFileVersionView(int Number, string Size, string Actor, ActorKind ActorKind, bool IsMe, string AtLabel, bool InUse);

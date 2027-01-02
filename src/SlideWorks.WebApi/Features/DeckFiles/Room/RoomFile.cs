namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// A file the room has (SW-569 C7). VersionId is the version in use; SlideIds are the live slides it goes with, in order.
public sealed record RoomFile(string Id, string Name, string Kind, string Size, Guid VersionId, IReadOnlyList<Guid> SlideIds);

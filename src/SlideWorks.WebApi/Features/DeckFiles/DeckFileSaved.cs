namespace SlideWorks.WebApi.Features.DeckFiles;

// What DeckFileStore.SaveAsync wrote: the name the file now has, and the number of the new version.
public sealed record DeckFileSaved(string FileId, string Name, int Version);

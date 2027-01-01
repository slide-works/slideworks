namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// One file of a deck as an editor reads it (src/contracts/screens/deck-files.json). Kind is the name's extension in capitals,
// or FILE. Size is a label made on the server. Note is null when empty. Version is the number of the version in use.
public sealed record DeckFileView(
    string Id,
    string Name,
    string Kind,
    string Size,
    bool Audience,
    string? Note,
    IReadOnlyList<DeckFileSlideView> Slides,
    int Version);

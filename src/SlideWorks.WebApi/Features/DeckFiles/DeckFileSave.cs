namespace SlideWorks.WebApi.Features.DeckFiles;

// What DeckFileStore.SaveAsync writes with received bytes. IsNew: FileId is a new DeckFile.NewId() and Name is required;
// otherwise the bytes are the file's next version. Tool is the MCP tool's name, null from the web. Authorize runs under
// the deck's lock and throws to refuse; it reads access fresh.
public sealed record DeckFileSave(
    string DeckId,
    string FileId,
    bool IsNew,
    DeckFileActor Actor,
    string? Tool,
    Func<CancellationToken, Task> Authorize)
{
    // Each of the following is left as it is when null. A Name that another live file has is refused, unless KeepBoth
    // takes the first free number.
    public string? Name { get; init; }

    public bool KeepBoth { get; init; }

    // Empty clears the note.
    public string? Note { get; init; }

    // The slides the file goes with from now on, all of them.
    public IReadOnlyList<Guid>? SlideIds { get; init; }

    public bool? ToAudience { get; init; }
}

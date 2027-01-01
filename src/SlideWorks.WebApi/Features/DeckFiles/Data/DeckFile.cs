using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// A file kept with a deck (SW-569 C1). Its bytes are those of its versions; the one in use is CurrentVersion. Removed by
// RemovedAt: the row, its versions, slides and blobs stay.
public class DeckFile
{
    public const string ID_PREFIX = "df_";

    // "df_" plus 12 characters from the DeckIds alphabet.
    public required string Id { get; set; }

    public required string DeckId { get; set; }

    public required string Name { get; set; }

    // The name as DeckFileNames.KeyOf folds it: one live file of a deck has each key.
    public required string NameKey { get; set; }

    public bool ToAudience { get; set; }

    // Null when there is none, never empty.
    public string? Note { get; set; }

    // The Number of the version in use.
    public int CurrentVersion { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }

    public static string NewId() => ID_PREFIX + DeckIds.New();
}

using SlideWorks.Core.Captions;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// Cleans one heard final line before it is translated. CleanAsync never throws except OperationCanceledException for the
// caller's own token. Ms runs from the start of CleanAsync to its result, on TimeProvider. Text is the cleaned line for Cleaned,
// "" for Empty, and the request's Text unchanged for Unchanged, TimedOut, Failed and Off. Its own budget is CleanupOptions.LateMs.
// Nothing here logs caption text.
public interface ICaptionCleaner
{
    // False when Captions:Cleanup:Endpoint is empty.
    bool Enabled { get; }

    Task<CleanupResult> CleanAsync(CleanupRequest request, CancellationToken cancellationToken);
}

// RecentFinals are oldest first. Lang is a LanguageCatalogue code.
public sealed record CleanupRequest(
    string Text,
    string Lang,
    IReadOnlyList<string> SlideLines,
    IReadOnlyList<string> RecentFinals,
    IReadOnlyList<DeckCorrection> Corrections);

// How cleaning one heard line ended. Stored by name on the line row.
public enum CleanupOutcome
{
    Off,
    Cleaned,
    Unchanged,
    Empty,
    TimedOut,
    Failed,
}

public sealed record CleanupResult(CleanupOutcome Outcome, string Text, string? ModelId, int Ms);

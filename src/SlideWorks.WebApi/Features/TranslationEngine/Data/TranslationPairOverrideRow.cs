namespace SlideWorks.WebApi.Features.TranslationEngine.Data;

// One language-pair override (SW-943 K8): the model that translates both directions of a pair (D2). The pair is stored
// once, with LangA < LangB by ordinal (a check holds it), and at most one live row (RemovedAt null) exists per pair.
// Removing an override sets RemovedAt; rows are never deleted. Only Features/TranslationEngine writes them
// (TranslationEngineDataGuardTests).
public class TranslationPairOverrideRow
{
    public Guid Id { get; set; }

    public required string LangA { get; set; }

    public required string LangB { get; set; }

    public required string ModelId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ChangedAt { get; set; }

    // The admin who last changed it; null if that person is unknown.
    public Guid? ChangedByUserId { get; set; }

    // When the override was removed; null while it is live.
    public DateTimeOffset? RemovedAt { get; set; }
}

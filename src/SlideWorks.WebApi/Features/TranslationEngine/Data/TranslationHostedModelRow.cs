namespace SlideWorks.WebApi.Features.TranslationEngine.Data;

// One OpenRouter model an admin added (SW-1261 C2). The Id is made from the OpenRouter name and never reused, and at most
// one live row (RemovedAt null) exists per RemoteModel. Removing sets RemovedAt; rows are never deleted. Only
// Features/TranslationEngine writes them (TranslationEngineDataGuardTests).
public class TranslationHostedModelRow
{
    public required string Id { get; set; }

    public required string DisplayName { get; set; }

    public required string RemoteModel { get; set; }

    // A JSON array of catalogue codes, in catalogue order.
    public required string LanguagesJson { get; set; }

    // Milliseconds.
    public int TimeoutMs { get; set; }

    public int Parallel { get; set; }

    public bool DenyDataCollection { get; set; }

    public bool ReasoningOff { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public Guid? CreatedByUserId { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }

    public Guid? RemovedByUserId { get; set; }
}

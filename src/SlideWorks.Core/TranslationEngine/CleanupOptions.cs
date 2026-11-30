namespace SlideWorks.Core.TranslationEngine;

// The caption cleanup step's settings, from the configuration section Captions:Cleanup. An empty Endpoint turns cleanup off.
// TimeoutMs is the pipeline's race for a line; LateMs is the cleaner's own budget and the window for a late revision.
public sealed record CleanupOptions(string? Endpoint, string ModelId, int TimeoutMs, int LateMs, int Parallel)
{
    public const string SECTION = "Captions:Cleanup";

    public const string DEFAULT_MODEL_ID = "cleanup";

    public const int DEFAULT_TIMEOUT_MS = 800;

    public const int DEFAULT_LATE_MS = 5000;
}

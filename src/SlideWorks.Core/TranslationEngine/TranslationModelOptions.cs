namespace SlideWorks.Core.TranslationEngine;

// One configured model (SW-943 K1): its llama-server Endpoint, the Adapter that builds its prompt, the catalogue codes in
// Languages, TimeoutMs (milliseconds, covering the slot wait and the HTTP call) and Parallel (its slots, at least 1, the
// same as the container's -np). Licence is shown on the admin page and may be missing. OpenRouter is set exactly when
// Adapter is OpenRouter.
public sealed record TranslationModelOptions(
    string Id,
    string DisplayName,
    string Endpoint,
    ModelAdapter Adapter,
    IReadOnlyList<string> Languages,
    int TimeoutMs,
    int Parallel,
    string? Licence,
    OpenRouterOptions? OpenRouter = null);

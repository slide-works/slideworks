namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// An add request that passed the rules, with its values trimmed and its languages in catalogue order (SW-1261 C4).
public sealed record ValidHostedModel(
    string RemoteModel,
    string DisplayName,
    IReadOnlyList<string> Languages,
    int TimeoutMs,
    int Parallel,
    bool DenyDataCollection,
    bool ReasoningOff);

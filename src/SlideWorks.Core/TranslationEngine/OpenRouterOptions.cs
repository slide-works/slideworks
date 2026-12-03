namespace SlideWorks.Core.TranslationEngine;

// What makes a model an OpenRouter model (SW-1261): the model's name at OpenRouter, the two request switches (D13), and
// when and by whom it was added.
public sealed record OpenRouterOptions(
    string RemoteModel,
    bool DenyDataCollection,
    bool ReasoningOff,
    DateTimeOffset AddedAt,
    Guid? AddedByUserId);

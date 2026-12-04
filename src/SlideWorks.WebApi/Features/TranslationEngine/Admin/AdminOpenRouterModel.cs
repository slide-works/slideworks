namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// What an OpenRouter card shows beyond AdminModelCard (SW-1261 C5): the model's name at OpenRouter, its two request switches,
// the credit the key has left ("No limit" or "$8.42", null until a key check has answered), a hint when it is down for a
// reason an admin can fix, and when and by whom it was added (AddedBy is null when the adder is unknown).
public sealed record AdminOpenRouterModel(
    string Id,
    string RemoteModel,
    bool DenyDataCollection,
    bool ReasoningOff,
    string? CreditLeft,
    string? HealthHint,
    string AddedLabel,
    string? AddedBy);

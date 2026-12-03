namespace SlideWorks.WebApi.Features.TranslationEngine;

// The last answer of OpenRouter's GET /api/v1/key (SW-1261 C7). LimitRemaining is null when the key has no limit.
public sealed record OpenRouterKeyCheck(bool Answered, decimal? LimitRemaining)
{
    public static readonly OpenRouterKeyCheck NotChecked = new(false, null);
}

namespace SlideWorks.Core.TranslationEngine;

// Which model translates a pair and why (SW-943 K4). ModelId is the chosen model; for RouteKind.None it is the model
// that would have been used when Reason is ModelDown, and null when Reason is NoModel.
public sealed record RouteDecision(string? ModelId, RouteKind Kind, RouteReason Reason);

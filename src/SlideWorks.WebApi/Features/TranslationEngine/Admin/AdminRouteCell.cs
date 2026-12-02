using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// One cell of "Every pair at a glance" (A < B by ordinal): the model that translates the pair after overrides, the
// default and live health. ModelId is null when Kind is None and no model would have been used.
public sealed record AdminRouteCell(string A, string B, string? ModelId, RouteKind Kind, RouteReason Reason);

using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// A model's health (SW-943 K7). DownSince is when the current run of failed checks began, null unless State is Down.
// Cause says why a Down model is down (SW-1261 C7); it is Unreachable for every self-hosted model.
public sealed record ModelHealthStatus(ModelHealthState State, DateTimeOffset? DownSince, ModelDownCause Cause = ModelDownCause.Unreachable);

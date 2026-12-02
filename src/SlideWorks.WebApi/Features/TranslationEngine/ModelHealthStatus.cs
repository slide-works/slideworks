using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// A model's health (SW-943 K7). DownSince is when the current run of failed checks began, null unless State is Down.
public sealed record ModelHealthStatus(ModelHealthState State, DateTimeOffset? DownSince);

namespace SlideWorks.WebApi.Features.TranslationEngine;

// A model's last hour of Live calls (SW-943 K6): every call counts in Calls; P50Ms and P95Ms are over its Translated
// calls, and null when there are none.
public sealed record ModelWindow(int Calls, int? P50Ms, int? P95Ms);

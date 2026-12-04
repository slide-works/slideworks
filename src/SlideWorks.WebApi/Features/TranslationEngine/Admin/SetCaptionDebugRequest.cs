using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// PUT /api/admin/translations/debug: turns the caption debug switch on or off.
public sealed record SetCaptionDebugRequest([property: JsonRequired] bool On);

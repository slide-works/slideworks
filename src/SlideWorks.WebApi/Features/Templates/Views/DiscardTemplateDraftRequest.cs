using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Templates.Views;

// POST /api/templates/{id}/discard-draft: the revision the person last saw, so a newer change is not thrown away.
public sealed record DiscardTemplateDraftRequest([property: JsonRequired] int Revision);

using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Usage.Admin;

// PUT /api/admin/usage. Saving either answer also answers the notice every admin sees.
public sealed record SetUsageRequest([property: JsonRequired] bool On);

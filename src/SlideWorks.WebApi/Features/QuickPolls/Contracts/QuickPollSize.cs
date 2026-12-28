using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// The body of POST .../quick-polls/{quick}/size (C2): whether the big screen shows the result small.
public sealed record QuickPollSize([property: JsonRequired] bool Small);

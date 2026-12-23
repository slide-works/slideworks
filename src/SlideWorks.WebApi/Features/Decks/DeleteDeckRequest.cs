using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks;

public sealed record DeleteDeckRequest([property: JsonRequired] bool Confirmed);

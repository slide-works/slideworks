using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks;

public sealed record RestoreDeckRequest([property: JsonRequired] bool Confirmed);

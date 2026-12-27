using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks;

// Inside is the ids of the decks inside that the person was shown (C6); null or left out means none.
public sealed record DeleteDeckRequest([property: JsonRequired] bool Confirmed, IReadOnlyList<string>? Inside = null);

using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime;

// How many distinct guests have joined the current session, connected now or not (SW-628): sent to audience-watch:{deckId},
// at most once a second per deck (J4).
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(JoinedCount), "joinedCount")]
//
// Revision grows with every count the roster reads, on any pod, and is left out when the count was not read from the roster.
// Two pods can send in either order, so a receiver ignores a count whose revision is lower than one it has shown. It is
// optional: a client that does not know it shows every count as before.
public record JoinedCount(string DeckId, int Count) : AudienceEvent(DeckId)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public long? Revision { get; init; }
}

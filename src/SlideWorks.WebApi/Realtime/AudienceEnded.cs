using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime;

// The live session ended: sent to audience:{deckId} (J4). Seq is from the same source as the audienceState seqs (ILiveSeq
// "audience"), taken under the deck's feed lease after every state the lease's holders composed, so a state with a seq at or
// below it is older than the end and a guest ignores it. Absent from an older server, and from an event built without one.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(AudienceEnded), "audienceEnded")]
public record AudienceEnded(string DeckId, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? Seq = null) : AudienceEvent(DeckId);

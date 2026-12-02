using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Captions;

// Where the captions are, sent to every guest and the owner's screens (L2). SpeakerName is the speaker's display name, null
// while the room is off; PausedBy is null unless paused.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(CaptionsState), "captionsState")]
public record CaptionsState(string DeckId, CaptionsRunState State, CaptionsPausedBy? PausedBy, IReadOnlyList<string> Listening, string? SpeakerName) : AudienceEvent(DeckId);

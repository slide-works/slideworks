using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Captions;

// One caption line sent to a group (L2). Group is where it goes: a guest language group or the owner's watch group; it is
// never written, and nullable like AudienceState.Group because System.Text.Json refuses a required property it ignores;
// the relay refuses a line with no group. From is the language it was heard in, Translated is false when the text is the
// heard text standing in for a translation that failed (D9).
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(CaptionLine), "caption")]
public record CaptionLine(string DeckId, long Seq, CaptionKind Kind, string Lang, string From, string Text, bool Translated, int Slide) : AudienceEvent(DeckId)
{
    [JsonIgnore]
    public string? Group { get; init; }

    // 0 for a first send; a final sent again with a higher revision replaces the shown one with the same Seq (C4).
    public int Revision { get; init; }

    // The text a translated line was translated from, only while the admin's caption debug switch is on; left out of the JSON
    // otherwise, so a line reads as it always has.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Source { get; init; }
}

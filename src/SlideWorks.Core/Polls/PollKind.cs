using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls;

// What a poll belongs to (SW-9 Q2): a slide's poll, whose options are its slide's slots, or the deck's Q&A poll, whose
// options are the room's questions, or one question of a quiz, or one the presenter asked mid-talk. On the wire it is
// "slide", "qa", "quiz" or "quick".
[JsonConverter(typeof(JsonStringEnumConverter<PollKind>))]
public enum PollKind
{
    [JsonStringEnumMemberName("slide")]
    Slide,

    [JsonStringEnumMemberName("qa")]
    Qa,

    // A round of one question of a quiz slide (C5). Its slide's Poll row keeps Slide.
    [JsonStringEnumMemberName("quiz")]
    Quiz,

    // A quick poll and its rounds (SW-619 C1). Neither has a slide.
    [JsonStringEnumMemberName("quick")]
    Quick,
}

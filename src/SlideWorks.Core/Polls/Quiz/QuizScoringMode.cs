using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Quiz;

// How a quiz gives points (C6, C9): for being right and fast, or for being right. On the wire it is "speed" or "accuracy".
[JsonConverter(typeof(JsonStringEnumConverter<QuizScoringMode>))]
public enum QuizScoringMode
{
    [JsonStringEnumMemberName("speed")]
    Speed,

    [JsonStringEnumMemberName("accuracy")]
    Accuracy,
}

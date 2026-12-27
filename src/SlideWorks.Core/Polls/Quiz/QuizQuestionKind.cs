using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Quiz;

// What a question of a quiz asks for (C4): one of its own options, or true or false. On the wire it is "pick" or "true-false".
[JsonConverter(typeof(JsonStringEnumConverter<QuizQuestionKind>))]
public enum QuizQuestionKind
{
    [JsonStringEnumMemberName("pick")]
    Pick,

    [JsonStringEnumMemberName("true-false")]
    TrueFalse,
}

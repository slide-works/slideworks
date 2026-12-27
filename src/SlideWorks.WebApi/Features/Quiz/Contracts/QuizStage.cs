using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// Which screen of the quiz the presenter is on (C10). On the wire it is "start", "question", "board" or "winners".
[JsonConverter(typeof(JsonStringEnumConverter<QuizStage>))]
public enum QuizStage
{
    [JsonStringEnumMemberName("start")]
    Start,

    [JsonStringEnumMemberName("question")]
    Question,

    [JsonStringEnumMemberName("board")]
    Board,

    [JsonStringEnumMemberName("winners")]
    Winners,
}

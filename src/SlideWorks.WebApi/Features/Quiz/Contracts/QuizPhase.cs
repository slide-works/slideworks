using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// Where the question on screen is (C10): waiting for the presenter, ready (the 3 s before it opens), open, closed or
// shown (the answer is out). Null outside the question stage. The poll's own phase keeps its three words beside it.
[JsonConverter(typeof(JsonStringEnumConverter<QuizPhase>))]
public enum QuizPhase
{
    [JsonStringEnumMemberName("waiting")]
    Waiting,

    [JsonStringEnumMemberName("ready")]
    Ready,

    [JsonStringEnumMemberName("open")]
    Open,

    [JsonStringEnumMemberName("closed")]
    Closed,

    [JsonStringEnumMemberName("shown")]
    Shown,
}

using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// The quiz object as a tool sent it (C6). A null member was left out. Correct is the raw value, checked against the
// slide's questions by QuizDrafts.Merge.
public sealed record QuizGiven(QuizScoringMode? Scoring, int? Limit, PollOpens? Opens, JsonElement? Correct);

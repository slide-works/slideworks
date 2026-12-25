using System.Text.Json.Serialization;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// One round in PollResultsSession (V9, V10): whether it is still open (then Answered, Joined, Rate and Counts are live and
// may change; a closed round's are final), the option texts its counts belong to (a closed round's from its Final, an open
// round's the slide's current ones), how many answered, how many had joined (when it closed, or now for an open round), the
// response rate (Answered ÷ Joined) and the count for each of those options. Counts always has as many entries as Options,
// except on a question's round (SW-10 C10): it has no Counts, and adds its Type, Settings (what it ran with) and Results, all left off a poll's.
public sealed record PollResultsRound(int Number, bool Open, IReadOnlyList<string> Options, int Answered, int Joined, double Rate, IReadOnlyList<int> Counts,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Type = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionRoundSettings? Settings = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionResults? Results = null);

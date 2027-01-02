using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Polls.Data;

// A round's result as it stood when the round closed (V2), stored as JSON on the round: the option texts it ran with, the
// count for each by position, and how many guests answered. Closed rounds keep their own texts (D13), so a later reword or
// an added option never changes them. A question (SW-10 C4) keeps its texts as Options, has no Counts and adds Results,
// and for a guess every Guess, ascending, which never leaves the server. Both are left out of a poll's. Every round
// that closes keeps the question's text as it was (a quiz round's since C5), so an old result reads right after the slide
// is edited. A poll also keeps the form its answers took, and a guess whose answer was shown the real number the room saw
// (SW-12 K3). Rounds closed before that have none of the three, except a quiz's question; they are not backfilled, and no
// output shows them yet.
public sealed record PollFinal(
    IReadOnlyList<string> Options,
    IReadOnlyList<int> Counts,
    int Answered,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionResults? Results = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int>? Guesses = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Question = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PollAnswersForm? Form = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Real = null);

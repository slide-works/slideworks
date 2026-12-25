using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Polls;

// The one place that decides which of a question round's stored values count, for the open round's tally and for the
// result a close keeps. An answer counts only while it fits the slide: a slide changed under an open round leaves ones that
// do not.
public static class QuestionCounting
{
    public static QuestionCounts Of(IQuestionType type, QuestionAsk ask, int textCount, IEnumerable<IReadOnlyList<int>?> values)
    {
        var answers = values.OfType<IReadOnlyList<int>>().Where(answer => type.Check(ask, textCount, answer) is null).ToList();
        var results = type.Count(ask, textCount, answers);
        return new QuestionCounts(answers.Count, results, type.Room(ask, results), type.Guesses(answers));
    }
}

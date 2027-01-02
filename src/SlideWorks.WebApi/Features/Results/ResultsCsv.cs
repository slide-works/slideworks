using System.Globalization;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure.Csv;

namespace SlideWorks.WebApi.Features.Results;

// A talk's results as a CSV (SW-12 K7): one line for each answer, of every round of every question, in the page's order.
// A quiz's places are left out, so no name is in the file.
public static class ResultsCsv
{
    private const string MIDDLE_GUESS = "Middle guess";
    private static readonly string[] COLUMNS = ["slide", "type", "question", "round", "answer", "count", "value"];

    public static byte[] Write(TalkResults talk)
        => CsvText.Write(Rows(talk).Prepend(COLUMNS));

    private static IEnumerable<string?[]> Rows(TalkResults talk)
        => from question in talk.Questions
           from round in question.Rounds
           from line in Lines(round)
           select new[]
           {
               Number(question.Slide), round.Type, line.Question ?? round.Question, Number(round.Number), line.Answer,
               Number(line.Count), line.Value,
           };

    // A kind this doesn't know must not leave its question out of the file without a word.
    private static IEnumerable<Line> Lines(TalkRound round) => round.Answers switch
    {
        RoundAnswers.Choices choices => choices.Options.Select(o => new Line(o.Text, o.Count)),
        RoundAnswers.Scales scales => scales.Rows.Select(r => new Line(r.Text, round.Answered, Average(r.Average))),
        RoundAnswers.Ranking ranking => ranking.Rows.Select(r => new Line(r.Text, round.Answered, Average(r.Average))),
        RoundAnswers.Points points => points.Rows.Select(r => new Line(
            r.Text,
            round.Answered,
            points.Voting == PointsVoting.Quadratic ? Number(r.Total) : Average(r.Average))),
        RoundAnswers.Guess guess => guess.Bins
            .Select(b => new Line($"{Number(b.From)} to {Number(b.To)}", b.Count))
            .Append(new Line(MIDDLE_GUESS, round.Answered, Number(guess.Middle))),
        RoundAnswers.Grid grid => grid.Items.Select(i => new Line(
            i.Text,
            round.Answered,
            i is { X: { } x, Y: { } y } ? Place(x, y) : null)),
        RoundAnswers.Pin pin => pin.Dots.Select(dot => new Line(Place(dot[0], dot[1]), dot[2])),
        RoundAnswers.WordList list => list.Words.Select(w => new Line(w.Text, w.Count)),
        RoundAnswers.Texts texts => texts.Answers.Select(a => new Line(a.Text, 1)),
        RoundAnswers.Quiz quiz => quiz.Questions.SelectMany(q => q.Options.Select(o => new Line(o.Text, o.Count, Question: q.Question))),
        RoundAnswers.Asked asked => asked.Items.Select(i => new Line(i.Text, i.Votes)),
        var unknown => throw new NotSupportedException($"The CSV has no lines for {unknown.GetType().Name}"),
    };

    private static string Place(int x, int y) => $"x {Number(x)}, y {Number(y)}";

    private static string? Average(decimal? average) => average?.ToString("0.#", CultureInfo.InvariantCulture);

    private static string? Number(int? number) => number?.ToString(CultureInfo.InvariantCulture);

    // Question is a quiz question's own text, in place of the round's.
    private sealed record Line(string Answer, int Count, string? Value = null, string? Question = null);
}

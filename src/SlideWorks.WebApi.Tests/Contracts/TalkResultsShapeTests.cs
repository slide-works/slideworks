using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// The results' records (SW-12 K2, K5) against talk-results.json, which the client builds its fixtures from.
[TestFixture]
public class TalkResultsShapeTests
{
    private const string FILE = "talk-results.json";

    private static readonly string[] _types =
        ["poll", "scales", "ranking", "points", "grid", "guess", "pin", "wordCloud", "openText", "quiz", "qa"];

    [Test]
    public void Sample_WhenReadIntoItsRecords_ShouldWriteTheSameJson()
    {
        var sample = Sample();

        var list = Read<TalkList>(sample.GetProperty("list"));
        var talk = Read<TalkView>(sample.GetProperty("talk"));
        var answers = Read<AnswerPage>(sample.GetProperty("answers"));

        SameJson(Write(list), sample.GetProperty("list"));
        SameJson(Write(talk), sample.GetProperty("talk"));
        SameJson(Write(answers), sample.GetProperty("answers"));
        var rounds = talk.Questions.SelectMany(q => q.Rounds).ToList();
        rounds.Select(r => r.Type).Distinct().ShouldBe(_types, ignoreOrder: true);
        rounds.Select(r => r.Answers.GetType()).Distinct().Count().ShouldBe(11);
    }

    [Test]
    public void Sample_WhenRead_ShouldHaveTheCasesTheClientNeeds()
    {
        var talk = Read<TalkView>(Sample().GetProperty("talk"));

        var questions = talk.Questions;

        questions.ShouldContain(q => q.Rounds.Count == 2 && q.Rounds.Select(r => r.Type).Distinct().Count() == 1);
        questions.ShouldContain(q => q.Rounds.Select(r => r.Type).SequenceEqual(new[] { "poll", "scales" }));
        questions.Count(q => q.Quick).ShouldBe(1);
        questions.ShouldContain(q => q.Deleted && q.Slide == null && q.SlideId == null);
        questions.ShouldContain(q => q.Edited);
        questions.SelectMany(q => q.Rounds).Select(r => r.Answers).OfType<RoundAnswers.Texts>().ShouldContain(t => t.Hidden > 0);
    }

    [Test]
    public void Guess_WhenNoNumberWasKept_ShouldLeaveRealOff()
    {
        var guess = new RoundAnswers.Guess(0, 10, [new QuestionResults.GuessBin(0, 10, 0)], null);

        var json = Write<RoundAnswers>(guess);

        json.GetProperty("kind").GetString().ShouldBe("guess");
        json.GetProperty("middle").ValueKind.ShouldBe(JsonValueKind.Null);
        json.TryGetProperty("real", out _).ShouldBeFalse();
    }

    [Test]
    public void Pin_WhenNobodyDroppedOne_ShouldWriteBusiestAsNull()
    {
        var pin = new RoundAnswers.Pin("kT3mZq8VbN2x", "A pipeline", [], null);

        var json = Write<RoundAnswers>(pin);

        json.GetProperty("busiest").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public void Answers_WhenWritten_ShouldUseTheContractsWords()
    {
        RoundAnswers[] answers =
        [
            new RoundAnswers.Ranking(RoundAnswers.RankingBy.Winner, []),
            new RoundAnswers.Points(PointsVoting.Quadratic, []),
            new RoundAnswers.WordList([new PollWord("late", 2)], 1, 0),
        ];

        var json = answers.Select(a => Write(a)).ToList();

        json[0].GetProperty("find").GetString().ShouldBe("winner");
        json[1].GetProperty("voting").GetString().ShouldBe("quadratic");
        json[2].GetProperty("kind").GetString().ShouldBe("words");
        json[2].GetProperty("words")[0].GetProperty("count").GetInt32().ShouldBe(2);
    }

    private static JsonElement Sample() =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), FILE)));

    private static T Read<T>(JsonElement sample) where T : class => sample.Deserialize<T>(JsonSerializerOptions.Web).ShouldNotBeNull();

    private static JsonElement Write<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    private static void SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()))
            .ShouldBeTrue($"The record's JSON differs from the sample.\nRecord: {actual.GetRawText()}\nSample: {example.GetRawText()}");
}

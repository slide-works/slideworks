using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// C10's who-may-know table, held over every phone sample of quiz.json: audienceState and guestView are all a phone gets.
[TestFixture]
public class QuizSamplePrivacyTests
{
    [Test]
    public void Phone_BeforeShown_ShouldNotHoldTheAnswer()
    {
        var before = States().Where(state => Phase(state.Sample) != "shown").ToList();

        var held = before.SelectMany(state => Phones(state.Sample).SelectMany(phone => Properties(phone, "correct"))
            .Where(correct => correct.ValueKind != JsonValueKind.Null).Select(_ => state.Name)).ToList();

        // The collector first: every sample carries the property, and the shown ones fill it.
        before.ShouldAllBe(state => Phones(state.Sample).SelectMany(phone => Properties(phone, "correct")).Count() == 2);
        States().Where(state => Phase(state.Sample) == "shown").SelectMany(state => Properties(state.Sample.GetProperty("audienceState"), "correct"))
            .ShouldContain(correct => correct.ValueKind == JsonValueKind.Number);
        held.ShouldBeEmpty();
    }

    [Test]
    public void Phone_InEveryState_ShouldHoldNoOtherName()
    {
        var states = States().ToList();

        var held = states.SelectMany(state =>
        {
            var own = Quiz(state.Sample.GetProperty("guestView")).GetProperty("name").GetString();
            var texts = Phones(state.Sample).SelectMany(Strings).ToList();
            return Others(state.Sample, own).Where(name => texts.Any(text => text.Contains(name, StringComparison.Ordinal))).Select(name => $"{state.Name}: {name}");
        }).ToList();

        states.Sum(state => Others(state.Sample, null).Count).ShouldBeGreaterThan(100);
        held.ShouldBeEmpty();
    }

    [Test]
    public void Phone_InEveryState_ShouldHoldNoOtherQuestion()
    {
        // The whole quiz, from the results sample: the question on screen and, once it opens, its options may be there.
        var results = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), QuizSamples.RESULTS_FILE));
        var quiz = JsonSerializer.Deserialize<JsonElement>(results).GetProperty("run").GetProperty("questions").EnumerateArray()
            .Select(question => question.GetProperty("question").GetString()!)
            .Concat(Properties(JsonSerializer.Deserialize<JsonElement>(results), "options").SelectMany(Strings))
            .Distinct().ToList();

        var states = States().ToList();
        var held = states.SelectMany(state =>
        {
            var control = state.Sample.GetProperty("pollControl").GetProperty("control");
            var allowed = Strings(control.GetProperty("options")).Append(control.GetProperty("question").GetString()!).ToList();
            var texts = Phones(state.Sample).SelectMany(Strings).ToList();
            return quiz.Except(allowed).Where(texts.Contains).Select(text => $"{state.Name}: {text}");
        }).ToList();

        quiz.Count.ShouldBeGreaterThan(8);
        states.SelectMany(state => Phones(state.Sample).SelectMany(Strings)).Intersect(quiz).ShouldNotBeEmpty();
        held.ShouldBeEmpty();
    }

    [Test]
    public void Phone_BeforeTheOpening_ShouldHoldNoOption()
    {
        var before = States().Where(state => Phase(state.Sample) is "waiting" or "ready").ToList();

        var options = before.SelectMany(state => Phones(state.Sample).SelectMany(phone => Properties(phone, "options")))
            .Select(list => list.GetArrayLength()).ToList();

        before.Count.ShouldBe(3);
        options.Count.ShouldBeGreaterThan(before.Count);
        options.ShouldAllBe(count => count == 0);
    }

    [Test]
    public void Phone_BeforeItMayKnow_ShouldHoldNoPointsOrPlace()
    {
        var states = States().ToList();
        string[] standing = ["points", "place", "moved", "right", "timeMs", "gained"];

        var held = states.Where(state => !MayKnow(state.Sample))
            .SelectMany(state => standing.Where(field => Quiz(state.Sample.GetProperty("guestView")).GetProperty(field).ValueKind != JsonValueKind.Null)
                .Select(field => $"{state.Name}: {field}"))
            .ToList();

        states.Count(state => !MayKnow(state.Sample)).ShouldBeGreaterThan(5);
        states.Where(state => MayKnow(state.Sample)).ShouldContain(state => Quiz(state.Sample.GetProperty("guestView")).GetProperty("points").ValueKind == JsonValueKind.Number);
        held.ShouldBeEmpty();
    }

    // The 409 of a late answer goes to a phone too (answer.late.current).
    [Test]
    public void Phone_WhenTheAnswerWasLate_ShouldHoldOnlyWhatItMay()
    {
        var file = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), QuizSamples.STATES_FILE));
        var current = JsonSerializer.Deserialize<JsonElement>(file).GetProperty("answer").GetProperty("late").GetProperty("current");
        var results = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), QuizSamples.RESULTS_FILE));
        var questions = JsonSerializer.Deserialize<JsonElement>(results).GetProperty("run").GetProperty("questions").EnumerateArray()
            .Select(question => question.GetProperty("question").GetString()!).ToList();
        var own = Quiz(current).GetProperty("name").GetString();
        var texts = Strings(current).ToList();

        var others = States().SelectMany(state => Others(state.Sample, own)).Distinct().ToList();

        others.Count.ShouldBeGreaterThan(20);
        others.Where(name => texts.Any(text => text.Contains(name, StringComparison.Ordinal))).ShouldBeEmpty();
        questions.Where(texts.Contains).ShouldBe([current.GetProperty("activity").GetProperty("question").GetString()!]);
        Properties(current, "correct").Select(correct => correct.ValueKind).ShouldBe([JsonValueKind.Null]);
        new[] { "points", "place", "moved", "right", "timeMs", "gained", "answer" }
            .ShouldAllBe(field => Quiz(current).GetProperty(field).ValueKind == JsonValueKind.Null);
    }

    // Once the answer to the last closed question is out, on a board, and after all three places are revealed.
    private static bool MayKnow(JsonElement sample)
    {
        var quiz = Quiz(sample.GetProperty("audienceState").GetProperty("activity"));
        return quiz.GetProperty("stage").GetString() switch
        {
            "start" => false,
            "board" => true,
            "winners" => quiz.GetProperty("revealed").GetInt32() == 3,
            _ => Phase(sample) == "shown" || (Phase(sample) != "closed" && quiz.GetProperty("question").GetInt32() > 1),
        };
    }

    private static IEnumerable<(string Name, JsonElement Sample)> States()
    {
        var file = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), QuizSamples.STATES_FILE));
        return JsonSerializer.Deserialize<JsonElement>(file).GetProperty("states").EnumerateObject().Select(state => (state.Name, state.Value)).ToList();
    }

    private static JsonElement Quiz(JsonElement message) => message.GetProperty("quiz");

    private static string? Phase(JsonElement sample) => Quiz(sample.GetProperty("audienceState").GetProperty("activity")).GetProperty("phase").GetString();

    private static IReadOnlyList<JsonElement> Phones(JsonElement sample) => [sample.GetProperty("audienceState"), sample.GetProperty("guestView")];

    // Every name the presenter's view has and this guest's doesn't go by.
    private static IReadOnlyList<string> Others(JsonElement sample, string? own)
    {
        var control = sample.GetProperty("pollControl");
        return Properties(control, "wall").SelectMany(Strings)
            .Concat(Properties(control, "name").SelectMany(Strings))
            .Where(name => name != own).Distinct().ToList();
    }

    private static IEnumerable<JsonElement> Properties(JsonElement element, string name) => element.ValueKind switch
    {
        JsonValueKind.Object => element.EnumerateObject().SelectMany(property => property.Name == name ? [property.Value] : Properties(property.Value, name)),
        JsonValueKind.Array => element.EnumerateArray().SelectMany(item => Properties(item, name)),
        _ => [],
    };

    private static IEnumerable<string> Strings(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.String => [element.GetString()!],
        JsonValueKind.Object => element.EnumerateObject().SelectMany(property => Strings(property.Value)),
        JsonValueKind.Array => element.EnumerateArray().SelectMany(Strings),
        _ => [],
    };
}

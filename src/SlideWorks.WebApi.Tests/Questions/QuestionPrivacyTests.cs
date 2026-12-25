using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What a guest may see of a question's results (SW-10 C5), on the raw frames and views, and the question in the guest's
// language. Through the real answer route, tally and publisher. The app is shared by the fixture, so each test seeds its
// own deck.
[TestFixture]
[CancelAfter(60000)]
public class QuestionPrivacyTests : PollTestFixture
{
    [TestCase(PollResults.AfterClose)]
    [TestCase(PollResults.AfterAnswer)]
    public async Task Frames_WhenResultsAreHidden_ShouldHoldNoNumberForAnyGuest(PollResults results)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: results);
        await using var waiting = await JoinAsync(question);
        await using var answered = await JoinAsync(question);
        (await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 4, 3 }, revision = 0 })).EnsureSuccessStatusCode();

        var frames = (await PublishAsync(question, waiting)).Concat(await PublishedAsync(answered)).ToList();
        var view = await ViewAsync(waiting, question);

        frames.ShouldContain(f => f.GetProperty("type").GetString() == "pollTally" && f.GetProperty("answered").GetInt32() == 1);
        frames.Where(f => f.GetProperty("type").GetString() == "pollTally")
            .ShouldAllBe(f => f.GetProperty("room").ValueKind == JsonValueKind.Null && f.GetProperty("counts").ValueKind == JsonValueKind.Null);
        frames.ShouldAllBe(f => !CarriesResults(f));
        view.GetProperty("tally").GetProperty("answered").GetInt32().ShouldBe(1);
        view.GetProperty("tally").GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
        CarriesResults(view).ShouldBeFalse();
    }

    [Test]
    public async Task View_WhenResultsAreAfterAnswer_ShouldGiveTheRoomOnlyToAGuestWhoAnswered()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: PollResults.AfterAnswer);
        await using var waiting = await JoinAsync(question);
        await using var answered = await JoinAsync(question);
        (await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 4, 3 }, revision = 0 })).EnsureSuccessStatusCode();

        var mine = await ViewAsync(answered, question);
        var theirs = await ViewAsync(waiting, question);

        mine.GetProperty("tally").GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe([4m, 3m]);
        theirs.GetProperty("tally").GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // The results group of an "afterAnswer" question: a guest who answered and watches gets the numbers there.
    [Test]
    public async Task WatchPoll_WhenTheGuestHasAnswered_ShouldReceiveTheRoomNumbers()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: PollResults.AfterAnswer);
        await using var watcher = await JoinAsync(question);
        (await watcher.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 4, 3 }, revision = 0 })).EnsureSuccessStatusCode();
        await watcher.WatchPollAsync(question.Slide.Code);

        var frames = await PublishAsync(question, watcher);

        var numbers = frames.Where(f => f.GetProperty("type").GetString() == "pollTally" && f.GetProperty("room").ValueKind == JsonValueKind.Array).ToList();
        numbers.ShouldNotBeEmpty();
        numbers.ShouldAllBe(f => f.GetProperty("counts").ValueKind == JsonValueKind.Null);
        numbers[^1].GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe([4m, 3m]);
    }

    // Revealing the results gives the same guest the numbers, so the hidden checks above can see them when they are there.
    [Test]
    public async Task Frames_WhenTheResultsAreRevealed_ShouldHoldTheRoomNumbers()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: PollResults.AfterClose);
        await using var waiting = await JoinAsync(question);
        await Rows.ValuesAsync(question.Round.Id, "first", 4, 3);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<IPolls>().RevealAsync(question.Slide.DeckId, question.Slide.Slide);
        }

        var frames = await PublishAsync(question, waiting);

        frames.ShouldContain(f => f.GetProperty("type").GetString() == "pollTally" && f.GetProperty("room").ValueKind == JsonValueKind.Array);
    }

    [Test]
    public async Task Activity_WhenTheGuestReadsGerman_ShouldHaveGermanLabels()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await TranslateAsync(question);
        await using var guest = await JoinAsync(question);

        var activity = (await ViewAsync(guest, question, "de")).GetProperty("activity");

        activity.GetProperty("ask").GetProperty("minLabel").GetString().ShouldBe("Gar nicht");
        activity.GetProperty("ask").GetProperty("maxLabel").GetString().ShouldBe("Völlig");
        Texts(activity).ShouldBe(["Wir kennen unsere Nutzer", "Wir reden über Fehler"]);
    }

    // The closed round keeps the texts it ran with. A statement reworded and translated again since has no translation
    // that matches the text the round ran with, so that one shows as it ran.
    [Test]
    public async Task Activity_WhenTheGuestReadsGermanAfterClose_ShouldTranslateTheTextsTheRoundRanWith()
    {
        const string REWORDED = "We talk about what broke";
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await TranslateAsync(question);
        await Rows.CloseAsync(question.Round.Id, 0);
        await Rows.LayoutAsync(question.Slide.SlideId, "scales", JsonSerializer.Serialize(new { question = QuestionSeed.QUESTION, statements = new[] { QuestionSeed.STATEMENTS[0], REWORDED } }));
        await TranslateAsync(question, REWORDED);
        await using var guest = await JoinAsync(question);

        var activity = (await ViewAsync(guest, question, "de")).GetProperty("activity");

        activity.GetProperty("phase").GetString().ShouldBe("closed");
        Texts(activity).ShouldBe(["Wir kennen unsere Nutzer", QuestionSeed.STATEMENTS[1]]);
    }

    // German for the slide's labels and statements; second is the second statement's text now.
    private async Task TranslateAsync(SeededQuestion question, string? second = null)
    {
        var translations = new TranslationRowSeed(Factory.Services);
        await translations.SettingsAsync(question.Slide.DeckId, enabled: true, "en", "de");
        await translations.LinesAsync(question.Slide.DeckId, question.Slide.Slide, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["de"] = new Dictionary<string, (string Text, string From)>
            {
                ["/statements/0"] = ("Wir kennen unsere Nutzer", QuestionSeed.STATEMENTS[0]),
                ["/statements/1"] = ("Wir reden über Fehler", second ?? QuestionSeed.STATEMENTS[1]),
                ["/minLabel"] = ("Gar nicht", "Not at all"),
                ["/maxLabel"] = ("Völlig", "Completely"),
            },
        });
        await RefreshAudienceAsync(question.Slide.DeckId);
    }

    private static IEnumerable<string> Texts(JsonElement activity) => activity.GetProperty("options").EnumerateArray().Select(o => o.GetString()!);

    private async Task<GuestClient> JoinAsync(SeededQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);
        return guest;
    }

    private static async Task<JsonElement> ViewAsync(GuestClient guest, SeededQuestion question, string? language = null)
    {
        var response = language is null ? await guest.GetPollAsync(question.Slide.Code) : await guest.GetPollAsync(question.Slide.Code, language);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // Publishes the slide once, then the marker, and returns the frames the guest got before it.
    private async Task<IReadOnlyList<JsonElement>> PublishAsync(SeededQuestion question, GuestClient guest)
    {
        await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(question.Slide.DeckId, question.Slide.Slide);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(question.Slide.DeckId));
        return await PublishedAsync(guest);
    }

    private static async Task<IReadOnlyList<JsonElement>> PublishedAsync(GuestClient guest)
    {
        var frames = new List<JsonElement>();
        for (var frame = await guest.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await guest.NextAudienceAsync())
        {
            frames.Add(frame);
        }
        return frames;
    }

    // True when, at any depth, there is anything a guest must never get: a presenter's view, results rows or an average.
    private static bool CarriesResults(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Object => element.EnumerateObject().Any(p => p.NameEquals("control") || p.NameEquals("rows") || p.NameEquals("average") || CarriesResults(p.Value)),
        JsonValueKind.Array => element.EnumerateArray().Any(CarriesResults),
        _ => false,
    };
}

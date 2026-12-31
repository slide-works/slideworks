using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The shapes of quick word clouds and short texts (SW-619 C11) against quickOpen in src/contracts/screens/quick-polls.json:
// seeded rows are read through the presenter's route and sent through the real publishers, and each answer is compared
// with its sample after the ids and the slide number are swapped for the sample's.
[TestFixture]
[CancelAfter(60000)]
public class QuickOpenContractTests : PollTestFixture
{
    private const int SAMPLE_SLIDE = 8;
    private const string WORD_CLOUD_SLOTS = """{"question":"One word?"}""";
    private const string OPEN_TEXT_SLOTS = """{"question":"Anything else?"}""";

    // Runs before the publishers' read of the round's quick poll, the one read of OpenRounds that joins QuickPolls.
    private readonly BeforeReadAction _beforeQuickRead = new("OpenRounds", "\"QuickPolls\"");

    private QuickPollSeed Quick => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_beforeQuickRead));

    [TearDown]
    public void DisarmTheRead() => _beforeQuickRead.Disarm();

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Publish_WhenThePollIsSmallAndWaitingToBeSaved_ShouldTellOnlyThePresenter(string preset)
    {
        var asked = await AskAsync(preset, Sample($"{preset}.views.closed.open"));
        await ChangeAsync(async db => (await db.QuickPolls.SingleAsync(q => q.Id == asked.Quick.Id)).Small = true);
        await Quick.RequestSaveAsync(asked.Quick.Id);

        var events = await PublishedAsync(asked.DeckId, () => PublishAsync(preset, asked.DeckId, asked.Slide));

        SettingsOf(events, OpenResponseTarget.Presenter).ShouldBe((true, "waiting"));
        SettingsOf(events, OpenResponseTarget.Audience).ShouldBe((false, "none"));
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Publish_WhenThePollIsDismissedBetweenTheReads_ShouldPublishNothing(string preset)
    {
        var asked = await AskAsync(preset, Sample($"{preset}.views.open.open"));
        var dismissed = false;
        _beforeQuickRead.Arm(async () =>
        {
            await Quick.DismissAsync(asked.Quick.Id);
            dismissed = true;
        });

        var events = await PublishedAsync(asked.DeckId, () => PublishAsync(preset, asked.DeckId, asked.Slide));

        dismissed.ShouldBeTrue();
        events.ShouldBeEmpty();
    }

    [TestCase("cloud", "open")]
    [TestCase("cloud", "hidden")]
    [TestCase("cloud", "closed")]
    [TestCase("cloud", "blank")]
    [TestCase("cloud", "newRound")]
    [TestCase("text", "open")]
    [TestCase("text", "hidden")]
    [TestCase("text", "closed")]
    [TestCase("text", "blank")]
    [TestCase("text", "newRound")]
    public async Task Control_WhenAQuickWordCloudIsCurrent_ShouldCarryQuick(string preset, string state)
    {
        var sample = Sample($"{preset}.views.{state}.open");
        var asked = await AskAsync(preset, sample);

        using var response = await Client.GetAsync(asked.Route);
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        Same(asked.AsSample(JsonNode.Parse(body)!), sample);
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Publish_WhenAWordIsHidden_ShouldLeaveItOffForTheRoom(string preset)
    {
        var asked = await AskAsync(preset, Sample($"{preset}.views.hidden.open"));

        var events = await PublishedAsync(asked.DeckId, () => PublishAsync(preset, asked.DeckId, asked.Slide));

        events.Count.ShouldBe(2);
        Same(asked.AsSample(EventFor(events, OpenResponseTarget.Presenter)), Sample($"{preset}.events.presenter"));
        Same(asked.AsSample(EventFor(events, OpenResponseTarget.Audience)), Sample($"{preset}.events.room"));
    }

    [TestCase("cloud", "words")]
    [TestCase("text", "answers")]
    public async Task PublishGone_WhenAWordCloudWasShowing_ShouldCarryItsIdAndNoWords(string preset, string entries)
    {
        var asked = await AskAsync(preset, Sample($"{preset}.views.open.open"));
        var showing = await PublishedAsync(asked.DeckId, () => PublishAsync(preset, asked.DeckId, asked.Slide));
        Serialise(EventFor(showing, OpenResponseTarget.Audience))[entries]!.AsArray().Count.ShouldBe(3);
        await Quick.DismissAsync(asked.Quick.Id);

        var events = await PublishedAsync(asked.DeckId, () => PublishGoneAsync(asked.Quick.Id));

        events.Count.ShouldBe(2);
        Same(asked.AsSample(EventFor(events, OpenResponseTarget.Presenter)), Sample($"{preset}.events.gone"));
        Same(asked.AsSample(EventFor(events, OpenResponseTarget.Audience)), Sample($"{preset}.events.gone"));
        using var response = await Client.GetAsync(asked.Route);
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task PublishGone_WhenTheAskedOnSlideIsDeleted_ShouldCarryTheAskedNumber()
    {
        var asked = await AskAsync("cloud", Sample("cloud.views.open.open"));
        await ChangeAsync(async db =>
        {
            (await db.QuickPolls.SingleAsync(q => q.Id == asked.Quick.Id)).AskedOnNumber = SAMPLE_SLIDE;
            (await db.Slides.SingleAsync(s => s.Id == asked.Quick.AskedOnSlideId)).DeletedAt = DateTimeOffset.UnixEpoch;
        });

        var events = await PublishedAsync(asked.DeckId, () => PublishGoneAsync(asked.Quick.Id));

        events.OfType<WordCloudTally>().Select(e => (e.Slide, e.Quick!.Dismissed)).ShouldBe([(SAMPLE_SLIDE, true), (SAMPLE_SLIDE, true)]);
    }

    [TestCase("word-cloud", WORD_CLOUD_SLOTS)]
    [TestCase("open-text", OPEN_TEXT_SLOTS)]
    public async Task Publish_WhenTheWordCloudIsASlides_ShouldLeaveQuickOff(string layout, string slots)
    {
        var seeded = await SeedPollAsync();
        await Rows.LayoutAsync(seeded.SlideId, layout, slots);
        var route = $"/api/decks/{seeded.DeckId}/slides/{seeded.Slide}/response";

        JsonNode? view = null;
        var events = await PublishedAsync(seeded.DeckId, async () =>
        {
            using var response = await Client.PostAsync($"{route}/open", null);
            view = JsonNode.Parse(await response.Content.ReadAsStringAsync());
        });

        view!["phase"]!.GetValue<string>().ShouldBe("open");
        events.Count.ShouldBe(2);
        foreach (var sent in events.Select(Serialise).Append(view.AsObject()))
        {
            sent.ContainsKey("round").ShouldBeTrue(sent.ToJsonString());
            sent.ContainsKey("quick").ShouldBeFalse(sent.ToJsonString());
            sent.ContainsKey("question").ShouldBeFalse(sent.ToJsonString());
        }
    }

    [TestCase("hide", null)]
    [TestCase("hide", "{}")]
    [TestCase("hide", "round")]
    [TestCase("restore", null)]
    [TestCase("restore", "round")]
    public async Task Hide_WhenTheBodyIsLeftOutOrNamesTheRound_ShouldAnswerTheView(string action, string? body)
    {
        var asked = await AskAsync("cloud", Sample("cloud.views.hidden.open"));
        var number = action == "hide" ? 1 : 3;
        var sent = body == "round" ? JsonSerializer.Serialize(new EntryChangeRequest(asked.RoundId.ToString()), JsonSerializerOptions.Web) : body;
        using var content = sent == null ? null : new StringContent(sent, Encoding.UTF8, "application/json");

        using var response = await Client.PostAsync($"{asked.Route}/entries/{number}/{action}", content);
        var text = await response.Content.ReadAsStringAsync();

        response.StatusCode.ShouldBe(HttpStatusCode.OK, text);
        var view = JsonNode.Parse(text)!;
        view["entries"]![number - 1]!["hidden"]!.GetValue<bool>().ShouldBe(action == "hide");
        view["quick"]!["id"]!.GetValue<string>().ShouldBe(asked.Quick.Id.ToString());
    }

    // The presenter's screen shows that the save waits; the phones are not told.
    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Save_WhenAClosedOneIsStillShowing_ShouldTellOnlyThePresenterItWaits(string preset)
    {
        var asked = await AskAsync(preset, Sample($"{preset}.views.closed.open"));

        var events = await PublishedAsync(asked.DeckId, async () =>
            (await Client.PostAsJsonAsync($"/api/decks/{asked.DeckId}/quick-polls/{asked.Quick.Id}/save", new { })).EnsureSuccessStatusCode());

        SettingsOf(events, OpenResponseTarget.Presenter).Saved.ShouldBe("waiting");
        SettingsOf(events, OpenResponseTarget.Audience).Saved.ShouldBe("none");
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public void Records_WhenAViewOrActivitySample_ShouldRoundTrip(string preset)
    {
        foreach (var state in new[] { "open", "hidden", "closed", "dismissed", "blank", "newRound" })
        {
            var sample = Sample($"{preset}.views.{state}");
            var answer = sample.Deserialize<QuickPollView>(JsonSerializerOptions.Web)!;
            answer.Poll.ShouldBeNull(state);
            Same(Serialise(answer), sample);
        }
        foreach (var state in new[] { "open", "closed", "blank", "newRound" })
        {
            var sample = Sample($"{preset}.activity.{state}");
            Same(Serialise(sample.Deserialize<PollActivity>(JsonSerializerOptions.Web)!), sample);
        }
    }

    [Test]
    public void Records_WhenARequestSample_ShouldKeepWhatItSays()
    {
        var cloud = Sample("requests.cloud").Deserialize<StartQuickPoll>(JsonSerializerOptions.Web)!;
        var text = Sample("requests.text").Deserialize<StartQuickPoll>(JsonSerializerOptions.Web)!;
        var hide = Sample("requests.hide").Deserialize<EntryChangeRequest>(JsonSerializerOptions.Web)!;

        cloud.Preset.ShouldBe(QuickPreset.Cloud);
        cloud.Question.ShouldNotBeNullOrEmpty();
        text.Preset.ShouldBe(QuickPreset.Text);
        Same(Serialise(hide), Sample("requests.hide"));
    }

    // A quick poll on a slide with no question of its own, with the rounds, words or answers its view sample shows.
    private async Task<Asked> AskAsync(string preset, JsonElement sample)
    {
        var seeded = await SeedPollAsync();
        var question = sample.GetProperty("question").GetString();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, preset == "cloud" ? QuickPreset.Cloud : QuickPreset.Text, question);
        var number = sample.GetProperty("number").GetInt32();
        for (var earlier = 1; earlier < number; earlier++)
        {
            await Quick.CloseOpenRoundAsync((await Quick.OpenRoundAsync(quick.Id)).Id);
        }
        var round = await Quick.OpenRoundAsync(quick.Id);
        var guest = 0;
        foreach (var entry in sample.GetProperty("entries").EnumerateArray())
        {
            var guests = entry.TryGetProperty("count", out var count) ? count.GetInt32() : 1;
            for (var sent = 0; sent < guests; sent++)
            {
                await Quick.EntryAsync(round.Id, $"guest-{guest++}", entry.GetProperty("text").GetString()!, entry.GetProperty("hidden").GetBoolean());
            }
        }
        if (sample.GetProperty("phase").GetString() == "closed")
        {
            await Quick.CloseOpenRoundAsync(round.Id);
        }
        await ChangeAsync(async db => (await db.OpenRounds.SingleAsync(r => r.Id == round.Id)).Revision = sample.GetProperty("revision").GetInt32());
        return new Asked(seeded.DeckId, seeded.OtherSlide, quick, round.Id, sample.GetProperty("quick").GetProperty("id").GetString()!, sample.GetProperty("round").GetString()!);
    }

    private async Task ChangeAsync(Func<AppDbContext, Task> change)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db);
        await db.SaveChangesAsync();
    }

    private Task PublishAsync(string preset, string deckId, int slide) => preset == "cloud"
        ? Factory.Services.GetRequiredService<IWordCloudPublisher>().PublishAsync(deckId, slide, CancellationToken.None)
        : Factory.Services.GetRequiredService<IOpenTextPublisher>().PublishAsync(deckId, slide, CancellationToken.None);

    // As the quick poll actions send it.
    private async Task PublishGoneAsync(Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var quick = await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
        await scope.ServiceProvider.GetRequiredService<QuickPollViews>().PublishGoneAsync(quick.DeckId, quick);
    }

    // The deck's audience events sent while act runs, read up to a marker published after it.
    private async Task<IReadOnlyList<AudienceEvent>> PublishedAsync(string deckId, Func<Task> act)
    {
        var bus = Factory.Services.GetRequiredService<IAudienceEvents>();
        var received = Channel.CreateUnbounded<AudienceEvent>();
        using var subscription = bus.Subscribe(deckId, e => received.Writer.WriteAsync(e).AsTask());
        await act();
        var marker = new AudienceEnded(deckId);
        await bus.PublishAsync(marker);
        var events = new List<AudienceEvent>();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        for (var next = await received.Reader.ReadAsync(timeout.Token); !ReferenceEquals(next, marker); next = await received.Reader.ReadAsync(timeout.Token))
        {
            if (next is WordCloudTally or OpenTextTally)
            {
                events.Add(next);
            }
        }
        return events;
    }

    private static AudienceEvent EventFor(IReadOnlyList<AudienceEvent> events, OpenResponseTarget target)
        => events.Single(e => (e as WordCloudTally)?.Target == target || (e as OpenTextTally)?.Target == target);

    private static (bool Small, string Saved) SettingsOf(IReadOnlyList<AudienceEvent> events, OpenResponseTarget target)
    {
        var quick = Serialise(EventFor(events, target))["quick"]!;
        return (quick["small"]!.GetValue<bool>(), quick["saved"]!.GetValue<string>());
    }

    private static JsonObject Serialise(AudienceEvent sent) => JsonSerializer.SerializeToNode(sent, JsonSerializerOptions.Web)!.AsObject();

    private static JsonElement Serialise<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    // A sample under quickOpen by its dotted path, such as "cloud.views.open".
    private static JsonElement Sample(string path)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quick-polls.json")));
        return path.Split('.').Aggregate(document.RootElement.GetProperty("quickOpen"), (element, name) => element.GetProperty(name)).Clone();
    }

    private static void Same(JsonNode actual, JsonElement expected)
        => JsonNode.DeepEquals(actual, JsonNode.Parse(expected.GetRawText()))
            .ShouldBeTrue($"Actual:   {actual.ToJsonString()}\nExpected: {expected.GetRawText()}");

    private static void Same(JsonElement actual, JsonElement expected) => Same(JsonNode.Parse(actual.GetRawText())!, expected);

    private sealed record Asked(string DeckId, int Slide, QuickPoll Quick, Guid RoundId, string SampleQuickId, string SampleRoundId)
    {
        public string Route => $"/api/decks/{DeckId}/slides/{Slide}/response";

        public JsonNode AsSample(AudienceEvent sent) => AsSample(Serialise(sent));

        // The seeded ids and slide number swapped for the sample's. An id that isn't the seeded one stays, and fails.
        public JsonNode AsSample(JsonNode actual)
        {
            var node = JsonNode.Parse(actual.ToJsonString()
                .Replace(Quick.Id.ToString(), SampleQuickId)
                .Replace(RoundId.ToString(), SampleRoundId))!.AsObject();
            if (node["slide"]?.GetValue<int>() == Slide)
            {
                node["slide"] = SAMPLE_SLIDE;
            }
            return node;
        }
    }
}

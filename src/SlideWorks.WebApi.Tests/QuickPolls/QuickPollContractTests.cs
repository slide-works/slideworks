using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The shapes of quick polls (SW-619 C2, C3, C4, C9, C10) against src/contracts/screens/quick-polls.json: the routes over
// HTTP with the services stood in, where `quick` is asked and left off, the gone event, and the records.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollContractTests : PollTestFixture
{
    private const string SAMPLES = "quick-polls.json";
    private const string QUICK = "3f6a1c2e-9b47-4d58-a1f0-7c2e5b90d001";
    private const string QUIZ_QUESTION = "Asked by the quiz";

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizViews.AddTo(services);
        services
            .AddSingleton<Calls>()
            .AddSingleton<IQuickPolls, StandInPolls>()
            .AddSingleton<IQuickPollSaves, StandInSaves>()
            .AddSingleton<IQuickPollControls, StandInControls>()
            .AddSingleton<IQuickPollActivity, StandInActivity>();
    }

    private Calls Log => Factory.Services.GetRequiredService<Calls>();

    [TestCase("POST", "", "requests.start", "open.yesNo", "Start 8 YesNo")]
    [TestCase("POST", "/" + QUICK + "/close", null, "closed.yesNo", "Close " + QUICK)]
    [TestCase("POST", "/" + QUICK + "/reveal", null, "open.number", "Reveal " + QUICK)]
    [TestCase("POST", "/" + QUICK + "/round", null, "newRound", "NewRound " + QUICK)]
    [TestCase("POST", "/" + QUICK + "/back", null, "dismissed", "Back " + QUICK)]
    [TestCase("POST", "/" + QUICK + "/size", "requests.size", "small", "Size " + QUICK + " True")]
    [TestCase("POST", "/" + QUICK + "/save", "requests.save", "items.waiting", "Save " + QUICK + " Who has tried this?")]
    [TestCase("GET", "", null, "list", "List")]
    public async Task Quick_WhenReadOverHttp_ShouldMatchItsSample(string method, string route, string? body, string answer, string call)
    {
        var deck = await DeckAsync();
        Log.Answer(deck, Sample(answer));
        using var request = new HttpRequestMessage(new HttpMethod(method), $"/api/decks/{deck}/quick-polls{route}");
        if (body != null)
        {
            request.Content = Json(Sample(body).GetRawText());
        }

        using var response = await Client.SendAsync(request);
        var json = await BodyAsync(response);

        response.StatusCode.ShouldBe(HttpStatusCode.OK, json.ToString());
        Same(json, Sample(answer));
        Log.For(deck).ShouldBe([call]);
    }

    [Test]
    public async Task Quick_WhenRefused_ShouldAnswerItsSample()
    {
        var refusals = Sample("refusals").EnumerateArray().ToList();
        var invalid = Sample("invalid").EnumerateArray().ToList();
        refusals.Count.ShouldBe(8);
        invalid.Count.ShouldBe(10);
        var deck = await DeckAsync();

        foreach (var (sample, status) in refusals.Select(r => (r, HttpStatusCode.Conflict))
                     .Concat(invalid.Select(r => (r, HttpStatusCode.BadRequest)))
                     .Append((Sample("notFound"), HttpStatusCode.NotFound)))
        {
            var error = sample.GetProperty("error").GetString()!;
            Log.Refuse(deck, status switch
            {
                HttpStatusCode.Conflict => new ConflictException(error),
                HttpStatusCode.BadRequest => new BadRequestException(error),
                _ => new NotFoundException(error),
            });

            using var response = await Client.PostAsync($"/api/decks/{deck}/quick-polls/{QUICK}/close", null);

            response.StatusCode.ShouldBe(status, error);
            Same(await BodyAsync(response), sample);
        }
    }

    [TestCase("""{"slide":1,"preset":"cloud"}""")]
    [TestCase("""{"slide":1,"preset":1}""")]
    [TestCase("""{"slide":1}""")]
    [TestCase("""{"preset":"yesNo"}""")]
    public async Task Start_WhenThePresetOrSlideIsNotOne_ShouldReturn400AndCallNothing(string body)
    {
        var deck = await DeckAsync();

        using var response = await Client.PostAsync($"/api/decks/{deck}/quick-polls", Json(body));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Log.For(deck).ShouldBeEmpty();
    }

    [Test]
    public async Task Start_WhenTheCallerCannotPresent_ShouldBeRefused()
    {
        var hidden = await DeckAsync();
        var shared = await DeckAsync();
        await Sharing.SharingApi.PutOkAsync(Client, shared, "link");
        using var alex = ClientFor(TestUser.Alex);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        using var bearer = Factory.CreateClient();
        bearer.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", agent.Tokens.AccessToken);
        var body = Sample("requests.start").GetRawText();

        using var cannotView = await alex.PostAsync($"/api/decks/{hidden}/quick-polls", Json(body));
        using var cannotPresent = await alex.PostAsync($"/api/decks/{shared}/quick-polls", Json(body));
        using var asAgent = await bearer.PostAsync($"/api/decks/{shared}/quick-polls", Json(body));

        cannotView.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        cannotPresent.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        // The presenter's routes take a person's sign-in only, so an agent's token doesn't get past it.
        asAgent.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        Log.For(hidden).ShouldBeEmpty();
        Log.For(shared).ShouldBeEmpty();
    }

    [Test]
    public async Task Control_WhenThePollIsASlides_ShouldLeaveQuickOff()
    {
        var poll = await SeedPollAsync();
        Log.Quick(poll.DeckId);

        var onPoll = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{poll.DeckId}/polls/{poll.Slide}");
        var elsewhere = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{poll.DeckId}/polls/{poll.OtherSlide}");

        onPoll.GetProperty("question").GetString().ShouldBe(PollSeed.QUESTION);
        onPoll.TryGetProperty("quick", out _).ShouldBeFalse(onPoll.ToString());
        // And asked last: a slide with no question of its own gets the quick poll.
        Same(elsewhere, Sample("open.yesNo.poll"));
    }

    [Test]
    public async Task Activity_WhenThePollIsASlides_ShouldLeaveQuickOff()
    {
        var poll = await SeedPollAsync();
        Log.Quick(poll.DeckId);

        var onPoll = await ActivityAsync(poll.DeckId);
        await MoveAsync(poll.DeckId, poll.OtherSlide);
        var elsewhere = await ActivityAsync(poll.DeckId);

        onPoll.GetProperty("question").GetString().ShouldBe(PollSeed.QUESTION);
        onPoll.TryGetProperty("quick", out _).ShouldBeFalse(onPoll.ToString());
        Same(elsewhere, Sample("activity.open.yesNo"));
        // The quick part's keys, pinned here: a slide's activity has none of them.
        elsewhere.GetProperty("quick").EnumerateObject().Select(p => p.Name).ShouldBe(["preset", "typed"]);
        elsewhere.EnumerateObject().Select(p => p.Name).ShouldBe([.. PollActivityKeys.All, "quick"], ignoreOrder: true);
    }

    [Test]
    public async Task Control_WhenTheSlideIsAQuiz_ShouldLeaveQuickOff()
    {
        var poll = await SeedPollAsync();
        Log.Quick(poll.DeckId);
        var quiz = Read<QuickPollView>("open.yesNo").Poll with { Question = QUIZ_QUESTION, Quick = null };
        Factory.Services.GetRequiredService<FakeQuizViews>().SetControl(poll.DeckId, poll.OtherSlide, quiz);

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{poll.DeckId}/polls/{poll.OtherSlide}");

        view.GetProperty("question").GetString().ShouldBe(QUIZ_QUESTION);
        view.TryGetProperty("quick", out _).ShouldBeFalse(view.ToString());
    }

    [Test]
    public async Task Activity_WhenTheSlideIsAQuiz_ShouldLeaveQuickOff()
    {
        var poll = await SeedPollAsync();
        Log.Quick(poll.DeckId);
        var quiz = Read<PollActivity>("activity.open.yesNo") with { Question = QUIZ_QUESTION, Quick = null };
        Factory.Services.GetRequiredService<FakeQuizViews>().SetActivity(poll.DeckId, poll.OtherSlide, quiz);
        await MoveAsync(poll.DeckId, poll.OtherSlide);

        var activity = await ActivityAsync(poll.DeckId);

        activity.GetProperty("question").GetString().ShouldBe(QUIZ_QUESTION);
        activity.TryGetProperty("quick", out _).ShouldBeFalse(activity.ToString());
    }

    [Test]
    public async Task PublishQuickGone_WhenASlideViewWasSent_ShouldCarryAHigherSeq()
    {
        var poll = await SeedPollAsync();
        var quickId = Guid.Parse(QUICK);

        // Slide 9 is not in the deck: the asked-on slide may have been deleted before the gone event.
        var events = await PublishedAsync(poll.DeckId, async () =>
        {
            await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(poll.DeckId, poll.Slide);
            await Factory.Services.GetRequiredService<IQuickGonePublisher>().PublishGoneAsync(poll.DeckId, 9, quickId);
        });

        var controls = events.OfType<PollControl>().Select(e => e.Control).ToList();
        controls.Count.ShouldBe(2);
        controls[0].Quick.ShouldBeNull();
        controls[1].Seq.ShouldBeGreaterThan(controls[0].Seq);
        var expected = Read<QuickPollView>("dismissed").Poll with { Seq = controls[1].Seq, Slide = 9 };
        Same(Serialise(controls[1]), Serialise(expected));
    }

    [Test]
    public async Task End_WhenTheTalkEnds_ShouldApplyTheWaitingSaves()
    {
        var poll = await SeedPollAsync();

        using var response = await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live");

        response.IsSuccessStatusCode.ShouldBeTrue();
        // Once, and only after the session's end is stored (C9).
        Log.For(poll.DeckId).ShouldBe([$"ApplyWaiting {poll.SessionId} ended: True"]);
    }

    [TestCase("open")]
    [TestCase("hidden")]
    [TestCase("closed")]
    public void Records_WhenEachPresetsSamples_ShouldRoundTrip(string state)
    {
        string[] presets = ["yesNo", "yesNoNotSure", "agree", "rating", "abcd", "number"];

        var differing = presets.Select(preset => Differs<QuickPollView>($"{state}.{preset}"))
            .Concat(presets.Select(preset => Differs<PollActivity>($"activity.{state}.{preset}")))
            .OfType<string>();

        differing.ShouldBeEmpty();
    }

    [Test]
    public void Records_WhenTheOtherSamples_ShouldRoundTrip()
    {
        string?[] differing =
        [
            .. new[] { "small", "newRound", "dismissed", "saved.waiting", "saved.slide" }.Select(Differs<QuickPollView>),
            .. new[] { "items.none", "items.waiting", "items.slide" }.Select(Differs<QuickPollItem>),
            Differs<QuickPollList>("list"),
            Differs<QuickPollList>("emptyList"),
        ];

        differing.OfType<string>().ShouldBeEmpty();
    }

    [TestCase("start")]
    [TestCase("startAbcd")]
    [TestCase("startNumber")]
    [TestCase("startBare")]
    public void Records_WhenARequestSample_ShouldKeepWhatItSays(string name)
    {
        var sample = Sample($"requests.{name}");

        var written = Serialise(Read<StartQuickPoll>($"requests.{name}"));

        // A request leaves off what it doesn't say, so only what it says is compared.
        foreach (var property in sample.EnumerateObject())
        {
            JsonNode.DeepEquals(JsonNode.Parse(written.GetProperty(property.Name).GetRawText()), JsonNode.Parse(property.Value.GetRawText()))
                .ShouldBeTrue(property.Name);
        }
    }

    [Test]
    public void Records_WhenTheResultsSamples_ShouldMatchPollResultsAndQuickPolls()
    {
        foreach (var name in new[] { "results.slide", "results.slideWithoutPoll" })
        {
            var sample = Sample(name);
            Same(Serialise(Read<DeckQuickPolls>(name)).GetProperty("quickPolls"), sample.GetProperty("quickPolls"));
            var rest = JsonNode.Parse(sample.GetRawText())!.AsObject();
            rest.Remove("quickPolls").ShouldBeTrue();
            Same(Serialise(sample.Deserialize<PollResultsView>(JsonSerializerOptions.Web)!), JsonSerializer.SerializeToElement(rest));
        }

        RoundTrips<DeckQuickPolls>("results.deck");

        // A round's settings are written without a discriminator, so a question's round is built rather than read.
        var question = JsonNode.Parse(Sample("results.question").GetRawText())!;
        var rounds = question["quickPolls"]![0]!["rounds"]!.AsArray();
        rounds.Count.ShouldBe(2);
        rounds.Select(round => round!.AsObject().Remove("settings")).ShouldBe([true, true]);
        var number = question.Deserialize<DeckQuickPolls>(JsonSerializerOptions.Web)!.QuickPolls[0];
        // Kept (C1): a closed round has an answer. The open round after it is listed with it.
        number.Rounds.Select(round => (round.Number, round.Open, Answered: round.Answered > 0)).ShouldBe([(1, false, true), (2, true, true)]);
        var built = new DeckQuickPolls(
            [number with { Rounds = [.. number.Rounds.Select(round => round with { Settings = new QuestionRoundSettings.Guess(0, 100) })] }]);
        Same(Serialise(built), Sample("results.question"));
    }

    [Test]
    public void Refusals_ShouldBeTheSamples()
    {
        var codes = Sample("refusals").EnumerateArray().Select(r => r.GetProperty("error").GetString());

        codes.ShouldBe(
        [
            QuickPollRefusals.NOT_LIVE, QuickPollRefusals.SLIDE_MOVED, QuickPollRefusals.SLIDE_HAS_QUESTION,
            QuickPollRefusals.QUICK_POLL_OPEN, QuickPollRefusals.WRONG_PHASE, QuickPollRefusals.ALREADY_VISIBLE,
            QuickPollRefusals.NO_ANSWERS, QuickPollRefusals.ALREADY_SAVED,
        ]);
    }

    private async Task<string> DeckAsync() => await Sharing.SharingApi.CreateDeckAsync(Client);

    private async Task<JsonElement> ActivityAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var activity = await scope.ServiceProvider.GetRequiredService<IAudienceActivity>().ForDeckAsync(deckId, null);
        return Serialise(activity);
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
            events.Add(next);
        }
        return events;
    }

    private static void RoundTrips<T>(string name) => Same(Serialise(Read<T>(name)), Sample(name));

    // The sample's name when its record doesn't write it back exactly, else null.
    private static string? Differs<T>(string name)
        => JsonNode.DeepEquals(JsonNode.Parse(Serialise(Read<T>(name)).GetRawText()), JsonNode.Parse(Sample(name).GetRawText())) ? null : name;

    // A sample by its dotted path, such as "open.yesNo".
    private static JsonElement Sample(string path)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), SAMPLES)));
        return path.Split('.').Aggregate(document.RootElement, (element, name) => element.GetProperty(name)).Clone();
    }

    private static T Read<T>(string name) => Sample(name).Deserialize<T>(JsonSerializerOptions.Web)!;

    private static JsonElement Serialise<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
        => await response.Content.ReadFromJsonAsync<JsonElement>();

    private static void Same(JsonElement actual, JsonElement expected)
        => JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(expected.GetRawText()))
            .ShouldBeTrue($"Actual:   {actual.GetRawText()}\nExpected: {expected.GetRawText()}");

    // What the stand-ins were asked and what they answer, by deck. The app is shared by the fixture, so each test uses decks
    // of its own.
    private sealed class Calls
    {
        private readonly ConcurrentDictionary<string, ConcurrentQueue<string>> _calls = new();
        private readonly ConcurrentDictionary<string, JsonElement> _answers = new();
        private readonly ConcurrentDictionary<string, Exception> _refusals = new();
        private readonly ConcurrentDictionary<string, bool> _quick = new();

        public void Answer(string deckId, JsonElement answer) => _answers[deckId] = answer;

        public void Refuse(string deckId, Exception refusal) => _refusals[deckId] = refusal;

        // The deck has a quick poll on every slide.
        public void Quick(string deckId) => _quick[deckId] = true;

        public bool HasQuick(string deckId) => _quick.ContainsKey(deckId);

        public IReadOnlyList<string> For(string deckId) => _calls.TryGetValue(deckId, out var calls) ? [.. calls] : [];

        public void Add(string deckId, string call) => _calls.GetOrAdd(deckId, _ => new()).Enqueue(call);

        public Task<T> ReplyAsync<T>(string deckId, string call)
        {
            if (_refusals.TryGetValue(deckId, out var refusal))
            {
                return Task.FromException<T>(refusal);
            }
            Add(deckId, call);
            return Task.FromResult(_answers[deckId].Deserialize<T>(JsonSerializerOptions.Web)!);
        }
    }

    private sealed class StandInPolls(Calls calls) : IQuickPolls
    {
        public Task<QuickPollView> StartAsync(string deckId, StartQuickPoll start)
            => calls.ReplyAsync<QuickPollView>(deckId, $"Start {start.Slide} {start.Preset}");

        public Task<QuickPollView> CloseAsync(string deckId, Guid quickId) => calls.ReplyAsync<QuickPollView>(deckId, $"Close {quickId}");

        public Task<QuickPollView> RevealAsync(string deckId, Guid quickId) => calls.ReplyAsync<QuickPollView>(deckId, $"Reveal {quickId}");

        public Task<QuickPollView> NewRoundAsync(string deckId, Guid quickId) => calls.ReplyAsync<QuickPollView>(deckId, $"NewRound {quickId}");

        public Task<QuickPollView> BackAsync(string deckId, Guid quickId) => calls.ReplyAsync<QuickPollView>(deckId, $"Back {quickId}");

        public Task<QuickPollView> SizeAsync(string deckId, Guid quickId, QuickPollSize size)
            => calls.ReplyAsync<QuickPollView>(deckId, $"Size {quickId} {size.Small}");
    }

    private sealed class StandInSaves(Calls calls, IServiceScopeFactory scopes) : IQuickPollSaves
    {
        public Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save)
            => calls.ReplyAsync<QuickPollItem>(deckId, $"Save {quickId} {save.Question}");

        public Task<QuickPollList> ListAsync(string deckId) => calls.ReplyAsync<QuickPollList>(deckId, "List");

        // Reads the session in a scope of its own, so it sees what is stored and not what the caller is still tracking.
        public async Task ApplyWaitingAsync(string deckId, Guid sessionId)
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ended = await db.AudienceSessions.AsNoTracking().AnyAsync(s => s.Id == sessionId && s.EndedAt != null);
            calls.Add(deckId, $"ApplyWaiting {sessionId} ended: {ended}");
        }
    }

    private sealed class StandInControls(Calls calls) : IQuickPollControls
    {
        public Task<PollControlView?> ControlAsync(string deckId, int slide)
            => Task.FromResult(calls.HasQuick(deckId) ? Read<QuickPollView>("open.yesNo").Poll : null);
    }

    private sealed class StandInActivity(Calls calls) : IQuickPollActivity
    {
        public Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide)
            => Task.FromResult(calls.HasQuick(deckId) ? Read<PollActivity>("activity.open.yesNo") : null);
    }
}

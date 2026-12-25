using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// Nobody but an editor or a presenter gets a guess's real number before it is shown (SW-10 C6): the raw frames and response
// bodies, searched for a number that can't turn up by chance. The number is written to the row, so this doesn't depend on
// the tools that set it. The same collectors find it once it is shown, so an empty search would be noticed.
[TestFixture]
[CancelAfter(60000)]
public class GuessPrivacyTests : PollTestFixture
{
    private const int REAL = 918273645;

    private const string NUMBER = "918273645";

    private const int CHANGED = 817263549;

    private const string NEW_NUMBER = "817263549";

    private static readonly string SLOTS = JsonSerializer.Serialize(new { question = "How many tests do we have?", lowest = 0, highest = 1_000_000_000 });

    private readonly CapturingLoggerProvider _logs = new();

    // Every class's log, not only one class's, down to Debug: the host runs at Information. At Trace the MCP library writes
    // every message it sends whole, which holds an editor's answer as it holds the slides' text.
    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<ILoggerFactory>(new LoggerFactory([_logs], new LoggerFilterOptions { MinLevel = LogLevel.Debug }));

    [Test]
    public async Task Log_WhenTheAnswerIsSetAndShown_ShouldNotHoldIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT, SLOTS, new { answer = REAL });
        var deck = question.Deck;
        await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide = LiveQuestion.SLIDE, answer = REAL });
        // Two refusals that could quote it: both given, and a range that would leave it outside.
        await SlideCalls.ErrorAsync(agent, "update_poll", new { deck, slide = LiveQuestion.SLIDE, answer = REAL, clear_answer = true });
        (await question.EditAsync(QuestionSeed.GUESS)).ShouldNotBeNull();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Code);
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = (await question.RoundsAsync()).Single().Id.ToString();
        (await guest.AnswerAsync(question.Code, new { round, values = new[] { 5 }, revision = 0 })).EnsureSuccessStatusCode();
        var polls = $"/api/decks/{deck}/polls/{LiveQuestion.SLIDE}";
        await BodyAsync(await Client.PostAsync($"{polls}/close", null), HttpStatusCode.OK);
        (await BodyAsync(await Client.PostAsync($"{polls}/answer", null), HttpStatusCode.OK)).ShouldContain(NUMBER);
        (await BodyAsync(await guest.GetPollAsync(question.Code), HttpStatusCode.OK)).ShouldContain(NUMBER);

        var lines = _logs.Lines;
        lines.ShouldContain(line => line.Contains($"{polls}/answer"));
        lines.ShouldContain(line => line.Contains("Microsoft.EntityFrameworkCore.Database.Command") && line.Contains("\"Polls\""));
        lines.Where(line => line.Contains(NUMBER)).ShouldBeEmpty();
    }

    [Test]
    public async Task Frames_WhenTheAnswerIsNotShown_ShouldNeverHoldIt()
    {
        var question = await CreateAsync();
        await using var waiting = await GuestClient.ConnectAsync(Factory);
        await using var answered = await GuestClient.ConnectAsync(Factory);
        var joins = new List<string> { await JoinAsync(waiting, question), await JoinAsync(answered, question) };
        var hidden = new List<string>();

        hidden.Add(await BodyAsync(await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 400_000_000 }, revision = 0 }), HttpStatusCode.OK));
        // Refusals: a number outside the range, a stale revision (whose body carries the guest's view) and a poll's answer.
        hidden.Add(await BodyAsync(await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { -1 }, revision = 1 }), HttpStatusCode.BadRequest));
        var stale = await BodyAsync(await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 5 }, revision = 0 }), HttpStatusCode.Conflict);
        stale.ShouldContain("\"activity\"");
        hidden.Add(stale);
        hidden.Add(await BodyAsync(await answered.AnswerAsync(question.Slide.Code, new { round = question.RoundId, picks = new[] { 0 }, revision = 1 }), HttpStatusCode.BadRequest));
        var open = await FramesAsync(question, waiting, answered);
        open.ShouldContain(frame => frame.Contains("\"pollTally\""));
        hidden.AddRange(open);
        hidden.AddRange(joins);
        hidden.Add(await ViewAsync(waiting, question));
        hidden.Add(await ViewAsync(answered, question));
        hidden.AddRange(await ViewerReadsAsync(question));

        await PostAsync(question, "close");
        var closed = await FramesAsync(question, waiting, answered);
        closed.ShouldContain(frame => frame.Contains("\"closed\""));
        hidden.AddRange(closed);
        hidden.Add(await ViewAsync(waiting, question));
        hidden.Add(await ViewAsync(answered, question));
        await using var late = await GuestClient.ConnectAsync(Factory);
        hidden.Add(await JoinAsync(late, question));
        hidden.Add(await ViewAsync(late, question));
        hidden.AddRange(await ViewerReadsAsync(question));

        hidden.ShouldAllBe(body => body.Length > 0);
        hidden.ShouldNotContain(body => body.Contains(NUMBER));

        // Shown: the same ways of looking find it, so they were looking in the right places.
        await PostAsync(question, "answer");
        (await FramesAsync(question, waiting)).ShouldContain(frame => frame.Contains(NUMBER));
        (await ViewAsync(waiting, question)).ShouldContain(NUMBER);
        await using var after = await GuestClient.ConnectAsync(Factory);
        (await JoinAsync(after, question)).ShouldContain(NUMBER);

        // A new round hides it again, in every frame the change sends.
        await DrainAsync(question, waiting);
        await PostAsync(question, "round");
        var next = await DrainAsync(question, waiting);
        next.ShouldContain(frame => frame.Contains("\"audienceState\"") && frame.Contains("\"number\":2"));
        next.ShouldNotContain(frame => frame.Contains(NUMBER));
        (await ViewAsync(waiting, question)).ShouldNotContain(NUMBER);
    }

    // The record an agent reads never holds the number, shown or not (C10).
    [Test]
    public async Task PollResultsAndDeck_WhenAnEditorsAgentReadsThem_ShouldNotHoldTheNumber()
    {
        var question = await CreateAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        foreach (var action in new[] { "close", "answer" })
        {
            await PostAsync(question, action);
            var results = (await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = question.Slide.DeckId, slide = question.Slide.Slide })).GetRawText();
            var deck = (await SlideCalls.OkAsync(agent, "get_deck", new { deck = question.Slide.DeckId })).GetRawText();
            results.ShouldContain("\"rounds\"");
            deck.ShouldContain("\"guess\"");
            results.ShouldNotContain(NUMBER);
            deck.ShouldNotContain(NUMBER);
        }
    }

    // A number changed after the answer was shown was never shown (C6): nothing the change sends, and nothing read after it,
    // holds the new one until the presenter shows it. By way of another layout and back the round is the slide's again.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Frames_WhenTheNumberChangesAfterItWasShown_ShouldHoldTheNewOneOnlyOnceShownAgain(bool byWayOfAnotherLayout)
    {
        var question = await CreateAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await JoinAsync(guest, question);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (deck, slide) = (question.Slide.DeckId, question.Slide.Slide);
        await SlideCalls.OkAsync(agent, "set_sharing", new { deck, level = "link" });
        await PostAsync(question, "close");
        await PostAsync(question, "answer");
        (await DrainAsync(question, guest)).ShouldContain(frame => frame.Contains(NUMBER));

        if (byWayOfAnotherLayout)
        {
            await ChangeSlideAsync(agent, question, "quote", """{"quote":"Keep","attribution":"Sam Rivera"}""");
            await ChangeSlideAsync(agent, question, GuessQuestion.LAYOUT, SLOTS);
            (await DrainAsync(question, guest)).ShouldNotBeEmpty();
            // The change of layout removed the number, so the round no longer says it was shown.
            (await BodyAsync(await Client.GetAsync($"/api/decks/{deck}/polls/{slide}"), HttpStatusCode.OK)).ShouldContain("\"answerShown\":false");
        }
        await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide, answer = CHANGED });

        // Only what the change itself sent: nothing is published by hand.
        var sent = await DrainAsync(question, guest);
        sent.ShouldContain(frame => frame.Contains("\"audienceState\"") && frame.Contains("\"closed\""));
        using var viewer = ClientFor(TestUser.Anonymous);
        await using var late = await GuestClient.ConnectAsync(Factory);
        var read = new List<string>(sent)
        {
            await JoinAsync(late, question),
            await ViewAsync(guest, question),
            await BodyAsync(await viewer.GetAsync($"/api/play/{deck}"), HttpStatusCode.OK),
        };
        read.ShouldNotContain(body => body.Contains(NEW_NUMBER) || body.Contains(NUMBER));
        var control = await BodyAsync(await Client.GetAsync($"/api/decks/{deck}/polls/{slide}"), HttpStatusCode.OK);
        control.ShouldContain("\"answerShown\":false");
        control.ShouldContain(NEW_NUMBER);

        await PostAsync(question, "answer");
        (await DrainAsync(question, guest)).ShouldContain(frame => frame.Contains(NEW_NUMBER));
        (await ViewAsync(guest, question)).ShouldContain(NEW_NUMBER);
    }

    private static async Task ChangeSlideAsync(McpTestClient agent, SeededQuestion question, string layout, string slots)
    {
        var revision = (await SlideCalls.SlidesAsync(agent, question.Slide.DeckId))[question.Slide.Slide - 1].GetProperty("revision").GetInt64();
        await SlideCalls.UpdateAsync(agent, question.Slide.DeckId, question.Slide.Slide, revision, slots, layout);
    }

    // Publishes a marker only, and returns the frames the guest got before it.
    private async Task<IReadOnlyList<string>> DrainAsync(SeededQuestion question, GuestClient guest)
    {
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(question.Slide.DeckId));
        var frames = new List<string>();
        for (var frame = await guest.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await guest.NextAudienceAsync())
        {
            frames.Add(frame.GetRawText());
        }
        return frames;
    }

    private async Task<SeededQuestion> CreateAsync()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT, SLOTS);
        await Rows.SettingsAsync(question.Slide.SlideId, PollSettings.Default with { Results = PollResults.AfterClose, Answer = REAL });
        await RefreshAudienceAsync(question.Slide.DeckId);
        return question;
    }

    private static async Task<string> JoinAsync(GuestClient guest, SeededQuestion question)
    {
        var state = (await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code)).GetRawText();
        state.ShouldContain("\"guess\"");
        return state;
    }

    private static async Task<string> ViewAsync(GuestClient guest, SeededQuestion question)
    {
        var body = await BodyAsync(await guest.GetPollAsync(question.Slide.Code), HttpStatusCode.OK);
        body.ShouldContain("\"activity\"");
        return body;
    }

    // What a signed-in person who may only read the deck gets: the deck, its play view, and refusals of the presenter's routes.
    private async Task<IReadOnlyList<string>> ViewerReadsAsync(SeededQuestion question)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await SlideCalls.OkAsync(agent, "set_sharing", new { deck = question.Slide.DeckId, level = "named", person = TestUser.Alex.Email, access = "read" });
        using var viewer = ClientFor(TestUser.Alex);
        // The deck page is for editors: what this shows is that a reader is refused it. A reader's deck view is the play view.
        var deck = await BodyAsync(await viewer.GetAsync($"/api/decks/{question.Slide.DeckId}"), HttpStatusCode.NotFound);
        var play = await BodyAsync(await viewer.GetAsync($"/api/play/{question.Slide.DeckId}"), HttpStatusCode.OK);
        play.ShouldContain("\"guess\"");

        var refused = await BodyAsync(await viewer.PostAsync($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}/answer", null), HttpStatusCode.Forbidden);

        using var stranger = ClientFor(TestUser.Mira);
        var control = await BodyAsync(await stranger.GetAsync($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}"), HttpStatusCode.NotFound);
        return [deck, play, refused, control];
    }

    private async Task PostAsync(SeededQuestion question, string action)
        => await BodyAsync(await Client.PostAsync($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}/{action}", null), HttpStatusCode.OK);

    // Publishes the slide once, then a marker, and returns every frame each guest got before it, as raw JSON.
    private async Task<IReadOnlyList<string>> FramesAsync(SeededQuestion question, params GuestClient[] guests)
    {
        await RefreshAudienceAsync(question.Slide.DeckId);
        await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(question.Slide.DeckId, question.Slide.Slide);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(question.Slide.DeckId));
        var frames = new List<string>();
        foreach (var guest in guests)
        {
            var before = frames.Count;
            for (var frame = await guest.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await guest.NextAudienceAsync())
            {
                frames.Add(frame.GetRawText());
            }
            frames.Count.ShouldBeGreaterThan(before);
        }
        return frames;
    }

    private static async Task<string> BodyAsync(HttpResponseMessage response, HttpStatusCode status)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, body);
        return body;
    }
}

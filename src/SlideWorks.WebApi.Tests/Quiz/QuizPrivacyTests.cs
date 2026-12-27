using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// What a phone may never be sent of a quiz (C10), over every path it has: the hub's pushes, JoinAudience and SetLanguage,
// the join page's state, GET …/poll and a refused answer, in the primary language and another. It runs with fake standings
// and again with the real ones. Each secret carries a marker, and each check first finds the markers the guest may see at that point.
[TestFixture(false)]
[TestFixture(true)]
[CancelAfter(120000)]
public class QuizPrivacyTests(bool realBoards) : PollTestFixture
{
    private const string OTHER_NAME = "OTHER-NAME-ALPHA";
    private const string SECOND_NAME = "OTHER-NAME-BETA";

    // Every marker of the slide, by question, in the primary language and in Thai.
    private static readonly string[][] _texts =
    [
        [LiveQuiz.Q1, "ONE-THAI-TEXT"],
        [LiveQuiz.Q2, "TWO-THAI-TEXT"],
        [LiveQuiz.Q3, "THREE-THAI-TEXT"],
    ];

    private static readonly string[][] _options =
    [
        [.. LiveQuiz.Q1_OPTIONS, "ONE-THAI-OPT"],
        [],
        [.. LiveQuiz.Q3_OPTIONS, "THREE-THAI-OPT"],
    ];

    // Keys that only the presenter's view or a tally has: none may reach a phone with a value.
    private static readonly string[] _forbiddenKeys = ["control", "counts", "tally", "gotRight", "wall", "board", "podium", "playing", "lead"];

    private FakeQuizBoards Boards => Factory.Services.GetRequiredService<FakeQuizBoards>();

    // The running of the quiz is faked too: this class writes the rows itself, so a move must change none.
    protected override void ConfigurePollServices(IServiceCollection services)
    {
        if (!realBoards)
        {
            FakeQuizBoards.AddTo(services);
        }
        FakeQuizRounds.AddTo(services);
    }

    [Test]
    public async Task Guest_ThroughTheWholeQuiz_ShouldNeverGetWhatItMayNotKnow()
    {
        var quiz = await QuizAsync();
        var one = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "other-1", OTHER_NAME);
        var two = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "other-2", SECOND_NAME);
        if (!realBoards)
        {
            Boards.Set(quiz.Run.Id, [new(one.Id, 900, 1, 2000, 1, null, 900), new(two.Id, 500, 1, 9000, 2, null, 500)]);
        }
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);
        await using var thai = await GuestClient.ConnectAsync(Factory);
        await thai.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);
        await thai.Connection.InvokeAsync("SetLanguage", quiz.Deck.Code, "th");
        var watch = new Watch(quiz, guest, thai);

        await CheckAsync(watch, step: 0, new May());

        await CheckAsync(watch, step: 1, new May(Question: 1));
        var round = await quiz.Seed.ScheduledAsync(quiz.Run, 1, Clock.GetUtcNow().AddSeconds(3));
        await CheckAsync(watch, step: 1, new May(Question: 1));
        await quiz.DropAsync(round, Clock.GetUtcNow());
        round = await OpenWithAnswersAsync(quiz, 1);
        await CheckAsync(watch, step: 1, new May(Question: 1, Options: true));
        await quiz.Seed.CloseAsync(round.Id);
        await CheckAsync(watch, step: 1, new May(Question: 1, Options: true));
        await quiz.ShowAsync(round.Id, Clock.GetUtcNow());
        await CheckAsync(watch, step: 1, new May(Question: 1, Options: true, Correct: true));

        await CheckAsync(watch, step: 2, new May());

        await CheckAsync(watch, step: 3, new May(Question: 2));
        var second = await OpenWithAnswersAsync(quiz, 2);
        await CheckAsync(watch, step: 3, new May(Question: 2, Options: true));
        await quiz.Seed.CloseAsync(second.Id, shown: true);
        await CheckAsync(watch, step: 3, new May(Question: 2, Options: true, Correct: true));

        var third = await OpenWithAnswersAsync(quiz, 3);
        await CheckAsync(watch, step: 4, new May(Question: 3, Options: true));
        await quiz.Seed.CloseAsync(third.Id, shown: true);
        await CheckAsync(watch, step: 4, new May(Question: 3, Options: true, Correct: true));

        foreach (var step in new[] { 5, 6, 7 })
        {
            await CheckAsync(watch, step, new May());
        }

        // The presenter's view of the same moment has what the phones were searched for, so the search would have found it.
        var presenter = await ControlAsync(quiz);
        presenter.GetRawText().ShouldContain(OTHER_NAME);
        presenter.GetRawText().ShouldContain(SECOND_NAME);
        Found(presenter, "podium").ShouldNotBeEmpty();
        Found(presenter, "wall").ShouldNotBeEmpty();

        await guest.DisposeAsync();
        await using var back = await GuestClient.ConnectAsync(Factory, guestId: guest.GuestId);
        await back.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);
        await CheckAsync(watch with { Guest = back }, step: 7, new May());
    }

    // Between a move and the arrival's commit the step being sent and the run's differ: a phone gets only what both allow.
    [TestCase(1, 3)]
    [TestCase(3, 1)]
    [TestCase(2, 1)]
    public async Task Guest_WhenTheRunIsNotOnTheSlidesStep_ShouldGetNoQuestion(int runStep, int sentStep)
    {
        var quiz = await QuizAsync();
        await quiz.RunStepAsync(runStep);
        await MoveAsync(quiz.Deck.DeckId, quiz.Deck.Slide, sentStep);
        await using var guest = await GuestClient.ConnectAsync(Factory);

        var state = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", quiz.Deck.Code);

        state.GetProperty("current").GetProperty("step").GetInt32().ShouldBe(sentStep);
        var slots = state.GetProperty("current").GetProperty("slots").GetRawText();
        slots.ShouldContain("Quiz title");
        _texts.SelectMany(t => t).Concat(_options.SelectMany(o => o)).ShouldAllBe(marker => !slots.Contains(marker));
    }

    [TestCase("no run")]
    [TestCase("broken settings")]
    [TestCase("not live")]
    public async Task Slots_WhenTheQuizCantBeRead_ShouldBlankEveryQuestion(string why)
    {
        var poll = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(poll.SlideId, slotsJson: LiveQuiz.SLOTS);
        if (why != "no run")
        {
            var run = await new QuizRowSeed(Factory.Services).RunAsync(poll.SlideId, poll.SessionId, step: 1);
            await new QuizRowSeed(Factory.Services).OpenAsync(run, 1);
        }
        if (why == "broken settings")
        {
            await new LiveQuiz(Factory.Services, poll, null!).SettingsAsync("{");
        }
        if (why == "not live")
        {
            (await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live")).EnsureSuccessStatusCode();
        }
        await using var scope = Factory.Services.CreateAsyncScope();

        var sent = await scope.ServiceProvider.GetRequiredService<IQuizViews>().SlotsForGuestsAsync(poll.DeckId, Slide(poll, LiveQuiz.SLOTS, step: 1));

        var slots = sent.Slots.GetRawText();
        sent.Slots.GetProperty("questions").GetArrayLength().ShouldBe(3);
        _texts.SelectMany(t => t).Concat(_options.SelectMany(o => o)).ShouldAllBe(marker => !slots.Contains(marker));
    }

    [TestCase("poll", LiveQuiz.SLOTS)]
    [TestCase("quiz", """{"title":"A template's own","questions":["ONE-TEXT"]}""")]
    [TestCase("quiz", """{"title":"A template's own"}""")]
    public async Task Slots_WhenNotAQuizWithQuestions_ShouldComeBackUnchanged(string layout, string json)
    {
        var poll = await SeedPollAsync();
        var current = Slide(poll, json, step: 0) with { Layout = layout };
        await using var scope = Factory.Services.CreateAsyncScope();

        var sent = await scope.ServiceProvider.GetRequiredService<IQuizViews>().SlotsForGuestsAsync(poll.DeckId, current);

        sent.ShouldBe(current);
    }

    private static AudienceSlide Slide(SeededPoll poll, string slots, int step)
        => new(poll.Slide, 2, QuizContent.LAYOUT, JsonSerializer.Deserialize<JsonElement>(slots), 9, step, false);

    private async Task<LiveQuiz> QuizAsync()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        var translations = new TranslationRowSeed(Factory.Services);
        await translations.SettingsAsync(quiz.Deck.DeckId, true, "en", "th");
        await translations.LinesAsync(quiz.Deck.DeckId, quiz.Deck.Slide, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = new Dictionary<string, (string Text, string From)>
            {
                ["/questions/0/question"] = ("ONE-THAI-TEXT", LiveQuiz.Q1),
                ["/questions/0/options/0"] = ("ONE-THAI-OPT", LiveQuiz.Q1_OPTIONS[0]),
                ["/questions/1/question"] = ("TWO-THAI-TEXT", LiveQuiz.Q2),
                ["/questions/2/question"] = ("THREE-THAI-TEXT", LiveQuiz.Q3),
                ["/questions/2/options/0"] = ("THREE-THAI-OPT", LiveQuiz.Q3_OPTIONS[0]),
            },
        });
        return quiz;
    }

    // An opened round that two other people have answered, with the tally told as the answer writer tells it.
    private async Task<PollRound> OpenWithAnswersAsync(LiveQuiz quiz, int question)
    {
        var round = await quiz.Seed.OpenAsync(quiz.Run, question);
        foreach (var other in new[] { "other-1", "other-2" })
        {
            await quiz.Seed.AnswerAsync(round.Id, other, 0, 1500);
        }
        var target = new PollRoundRef(quiz.Deck.DeckId, PollKind.Quiz, quiz.Deck.Slide, quiz.Deck.SlideId, quiz.Deck.SessionId.ToString(), round.Id.ToString(), 2);
        await Factory.Services.GetRequiredService<IPollTallies>().ApplyAsync(target, [], [0]);
        return round;
    }

    // Brings the room to the step, then searches everything each guest is sent or can read.
    private async Task CheckAsync(Watch watch, int step, May may)
    {
        var (quiz, guest, thai) = watch;
        await quiz.RunStepAsync(step);
        // The rows are written here, so the Revision is raised here, as running the quiz would: the real standings read it.
        await RaiseAsync(quiz);
        await MoveAsync(quiz.Deck.DeckId, quiz.Deck.Slide, step);
        await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(quiz.Deck.DeckId, quiz.Deck.Slide);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(quiz.Deck.DeckId));
        var code = quiz.Deck.Code;
        // Never the open round's id: an answer to that one is accepted once quizzes take answers.
        var answer = new { round = Guid.NewGuid().ToString(), picks = new[] { 0 }, revision = 0 };

        foreach (var (who, language) in new[] { (guest, (string?)null), (thai, "th") })
        {
            var received = new List<(string Path, JsonElement Json)>();
            // A connection that already left has nothing more pushed to it.
            if (who.Connection.State == HubConnectionState.Connected)
            {
                for (var frame = await who.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await who.NextAudienceAsync())
                {
                    received.Add(("push", frame));
                }
                received.ShouldContain(r => r.Json.GetProperty("type").GetString() == "audienceState", $"step {step}");
            }
            received.ShouldAllBe(r => r.Json.GetProperty("type").GetString() != "pollTally", $"step {step}");

            await using var joiner = await GuestClient.ConnectAsync(Factory, guestId: who.GuestId);
            var joined = await joiner.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
            if (language is not null)
            {
                joined = await joiner.Connection.InvokeAsync<JsonElement>("SetLanguage", code, language);
            }
            received.Add(("hub", joined));
            var prefix = language is null ? "" : "/" + language;
            received.Add(("join", await ReadAsync(await who.GetPathAsync($"{prefix}/api/join/{code}"), HttpStatusCode.OK)));
            received.Add(("poll", await ReadAsync(await who.GetPathAsync($"{prefix}/api/join/{code}/poll"), HttpStatusCode.OK)));
            var refused = language is null ? await who.AnswerAsync(code, answer) : await who.AnswerAsync(code, answer, language);
            received.Add(("refused answer", await ReadAsync(refused, HttpStatusCode.Conflict)));

            foreach (var (path, json) in received)
            {
                Check(json, may, $"step {step}, {language ?? "primary"}, {path}");
            }
            // The slide itself has the question and, once it opens, the options.
            foreach (var (path, json) in received.Where(r => r.Path is "hub" or "join"))
            {
                var slide = path == "join" ? json.GetProperty("state").GetProperty("current") : json.GetProperty("current");
                slide.GetProperty("step").GetInt32().ShouldBe(step);
                if (may.Question is { } current)
                {
                    var asked = slide.GetProperty("slots").GetProperty("questions")[current - 1];
                    asked.GetProperty("question").GetString().ShouldBe(_texts[current - 1][language is null ? 0 : 1], $"step {step}, {path}");
                    asked.GetProperty("options").GetArrayLength().ShouldBe(may.Options && _options[current - 1].Length > 0 ? LiveOptions(current) : 0, $"step {step}, {path}");
                }
            }
            // What may be seen is there, so the search looks in the right place.
            var all = string.Concat(received.Select(r => r.Json.GetRawText()));
            if (may.Question is { } number)
            {
                all.ShouldContain(_texts[number - 1][language is null ? 0 : 1], customMessage: $"step {step}");
                if (may.Options && _options[number - 1].Length > 0)
                {
                    all.ShouldContain(_options[number - 1][1], customMessage: $"step {step}");
                }
            }
            if (may.Correct)
            {
                received.SelectMany(r => Found(r.Json, "correct")).ShouldNotBeEmpty($"step {step}");
            }
        }
    }

    private async Task RaiseAsync(LiveQuiz quiz)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.QuizRuns.Where(r => r.Id == quiz.Run.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Revision, r => r.Revision + 1));
    }

    private static int LiveOptions(int question) => (question == 1 ? LiveQuiz.Q1_OPTIONS : LiveQuiz.Q3_OPTIONS).Length;

    private static void Check(JsonElement json, May may, string at)
    {
        var text = json.GetRawText();
        text.ShouldNotContain("OTHER-NAME", customMessage: at);
        for (var index = 0; index < _texts.Length; index++)
        {
            var shown = may.Question == index + 1;
            foreach (var marker in shown ? [] : _texts[index])
            {
                text.ShouldNotContain(marker, customMessage: at);
            }
            foreach (var marker in shown && may.Options ? [] : _options[index])
            {
                text.ShouldNotContain(marker, customMessage: at);
            }
        }
        if (!may.Correct)
        {
            Found(json, "correct").ShouldBeEmpty(at);
        }
        foreach (var key in _forbiddenKeys)
        {
            Found(json, key).ShouldBeEmpty($"{at}: {key}");
        }
    }

    // Every value under this key, at any depth, that isn't null.
    private static IEnumerable<JsonElement> Found(JsonElement element, string key) => element.ValueKind switch
    {
        JsonValueKind.Object => element.EnumerateObject().SelectMany(p =>
            p.NameEquals(key) && p.Value.ValueKind != JsonValueKind.Null ? [p.Value] : Found(p.Value, key)),
        JsonValueKind.Array => element.EnumerateArray().SelectMany(item => Found(item, key)),
        _ => [],
    };

    private async Task<JsonElement> ControlAsync(LiveQuiz quiz)
    {
        var response = await Client.GetAsync($"/api/decks/{quiz.Deck.DeckId}/polls/{quiz.Deck.Slide}");
        return await ReadAsync(response, HttpStatusCode.OK);
    }

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        response.StatusCode.ShouldBe(expected);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // What a phone may know at a moment: the current question's number, its options and its correct option.
    private sealed record May(int? Question = null, bool Options = false, bool Correct = false);

    private sealed record Watch(LiveQuiz Quiz, GuestClient Guest, GuestClient Thai);
}

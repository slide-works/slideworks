using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Questions;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// update_slide and delete_slide on a quiz (C6): before it is played, while a question is on and afterwards. The deck is
// live with the quiz on slide 2; runs and rounds are seeded, as the running of a quiz writes them.
[TestFixture]
[CancelAfter(60000)]
public class QuizEditTests : PollTestFixture
{
    private const string PLAYED = "poll_open: the quiz is being played, so ";

    private const string STILL_ALLOWED = " can't change; you can still reword, and change quiz.correct, quiz.limit and quiz.opens";

    private const string TITLE = "On-call, a week later";

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollPublisher.AddTo(services);
        FakeQuizChanges.AddTo(services);
        services.AddSingleton<FakeAudienceRelay>().AddSingleton<IAudienceRelay>(provider => provider.GetRequiredService<FakeAudienceRelay>());
    }

    private QuizRowSeed Quiz => new(Factory.Services);

    private FakePollPublisher Published => Factory.Services.GetRequiredService<FakePollPublisher>();

    private FakeQuizChanges Changes => Factory.Services.GetRequiredService<FakeQuizChanges>();

    private FakeAudienceRelay Relay => Factory.Services.GetRequiredService<FakeAudienceRelay>();

    [TestCase("$.questions[0].question", "Who gets the first page?")]
    [TestCase("$.questions[0].options[1]", "The team lead")]
    [TestCase("$.questions[2].options[0]", "Nothing at all")]
    public async Task Update_WhenAQuestionChangesWithoutCorrect_ShouldBeRefused(string path, string text)
    {
        var quiz = await CreateAsync();
        var slots = Slots(root => SetAt(root, path, text));

        (await quiz.EditAsync(slots)).ShouldBe("quiz.correct: send it again when the questions change");

        (await StoredAsync(quiz)).ToJson().ShouldBe(QuizRowSeed.Settings.ToJson());
    }

    [Test]
    public async Task Update_WhenOnlyTheTitleChanges_ShouldKeepTheSettingsAndAnnounce()
    {
        var quiz = await CreateAsync();

        (await quiz.EditAsync(Slots(root => root["title"] = TITLE))).ShouldBeNull();

        (await StoredAsync(quiz)).ToJson().ShouldBe(QuizRowSeed.Settings.ToJson());
        Published.PublishedFor(quiz.Deck).ShouldBe([LiveQuestion.SLIDE]);
        Changes.MarkedFor(quiz.Deck).ShouldBeEmpty();
    }

    [Test]
    public async Task Update_WhenOneSettingIsGiven_ShouldKeepTheOthers()
    {
        var quiz = await CreateAsync();

        (await EditAsync(quiz, Slots(), new { limit = 45 })).ShouldBeNull();

        var stored = await StoredAsync(quiz);
        stored.Limit.ShouldBe(45);
        stored.Correct.ShouldBe(QuizRowSeed.Settings.Correct);
    }

    [Test]
    public async Task Update_WhenPlayed_ShouldOnlyReword()
    {
        var quiz = await CreateAsync();
        await PlayAsync(quiz);
        var refused = new (string Slots, object? Quiz, string Error)[]
        {
            (Slots(root => Questions(root).Add(Questions(root)[0]!.DeepClone())), new { correct = new[] { 1, 2, 1, 1 } },
                $"{PLAYED}the number of questions (it has 3){STILL_ALLOWED}"),
            (Slots(root => Questions(root)[0]!["options"]!.AsArray().RemoveAt(2)), new { correct = new[] { 1, 2, 1 } },
                $"{PLAYED}the number of options of quiz.questions[0] (it has 3){STILL_ALLOWED}"),
            (Slots(root => Questions(root)[1] = JsonNode.Parse("""{"question":"Wait?","options":["Yes","No"],"leaderboard":true}""")),
                new { correct = new[] { 1, 2, 1 } }, $"{PLAYED}the kind of quiz.questions[1]{STILL_ALLOWED}"),
            (Slots(root => Questions(root)[1]!["leaderboard"] = false), null, $"{PLAYED}the leaderboard of quiz.questions[1]{STILL_ALLOWED}"),
            (Slots(), new { scoring = "accuracy" }, $"{PLAYED}quiz.scoring{STILL_ALLOWED}"),
            // Answers are stored by position, so a new order is refused even with the key moved to match.
            (Slots(root => Swap(Questions(root), 0, 1)), new { correct = new[] { 2, 1, 1 } },
                $"{PLAYED}the order of the questions (quiz.questions[0] now holds what quiz.questions[1] had){STILL_ALLOWED}"),
            (Slots(root => Swap(Questions(root)[0]!["options"]!.AsArray(), 0, 1)), new { correct = new[] { 2, 2, 1 } },
                $"{PLAYED}the order of the options of quiz.questions[0] (options[0] now holds what options[1] had){STILL_ALLOWED}"),
            (Slots(root =>
            {
                Swap(Questions(root), 0, 2);
                Questions(root)[2]!["options"]![0] = "The lead";
            }), new { correct = new[] { 1, 2, 1 } },
                $"{PLAYED}the order of the questions (quiz.questions[0] now holds what quiz.questions[2] had){STILL_ALLOWED}"),
        };

        foreach (var (slots, settings, error) in refused)
        {
            (await EditAsync(quiz, slots, settings)).ShouldBe(error);
        }
        (await quiz.EditAsync("""{"headline":"Keep","items":["One","Two"]}""", "bullets")).ShouldBe($"{PLAYED}the layout{STILL_ALLOWED}");

        (await StoredAsync(quiz)).ToJson().ShouldBe(QuizRowSeed.Settings.ToJson());
        Published.PublishedFor(quiz.Deck).ShouldBeEmpty();

        var reworded = Slots(root => Questions(root)[0]!["question"] = "Who gets the first page?");
        (await EditAsync(quiz, reworded, new { correct = new[] { 1, 2, 1 }, limit = 45, opens = "manual" })).ShouldBeNull();
        (await StoredAsync(quiz)).Limit.ShouldBe(45);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Update_WhenAQuestionIsOn_ShouldRefuseEvenTheTitle(bool open)
    {
        var quiz = await CreateAsync();
        var run = await Quiz.RunAsync(quiz.SlideId, quiz.SessionId);
        var round = open ? await Quiz.OpenAsync(run, 1) : await Quiz.ScheduledAsync(run, 1, Clock.GetUtcNow().AddSeconds(3));
        const string Refusal = "poll_open: the quiz is being played, so nothing on the slide can change while question 1 is on; try again when the presenter has closed it; set_notes and move_slide still work";

        (await quiz.EditAsync(Slots(root => root["title"] = TITLE))).ShouldBe(Refusal);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        (await SlideCalls.ErrorAsync(agent, "delete_slide", new { deck = quiz.Deck, slide = LiveQuestion.SLIDE }))
            .ShouldBe(Refusal.Replace("nothing on the slide can change", "the slide can't be deleted", StringComparison.Ordinal));
        Published.PublishedFor(quiz.Deck).ShouldBeEmpty();

        await Quiz.CloseAsync(round.Id);
        (await quiz.EditAsync(Slots(root => root["title"] = TITLE))).ShouldBeNull();
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck = quiz.Deck, slide = LiveQuestion.SLIDE });
    }

    // Two questions with one text are told apart by their options.
    [Test]
    public async Task Update_WhenPlayedQuestionsShareAText_ShouldStillRefuseASwap()
    {
        const string Twins = """
            {"title":"Twins","questions":[
              {"question":"Which is right?","options":["North","South"]},
              {"question":"Which is right?","options":["East","West"]},
              {"question":"Who is paged first?","options":["The primary","The manager"]}]}
            """;
        var quiz = await CreateAsync();
        await Quiz.QuizAsync(quiz.SlideId, slotsJson: Twins);
        await PlayAsync(quiz);
        var slots = JsonNode.Parse(Twins)!;
        Swap(Questions(slots), 0, 1);

        (await EditAsync(quiz, slots.ToJsonString(), new { correct = new[] { 1, 2, 1 } }))
            .ShouldBe($"{PLAYED}the order of the questions (quiz.questions[0] now holds what quiz.questions[1] had){STILL_ALLOWED}");
        var reworded = JsonNode.Parse(Twins)!;
        Questions(reworded)[1]!["question"] = "Which one is right?";
        (await EditAsync(quiz, reworded.ToJsonString(), new { correct = new[] { 1, 2, 1 } })).ShouldBeNull();
    }

    // A translation is keyed by position, so it stays allowed while a question is on, as with a poll.
    [Test]
    public async Task TranslateSlides_WhenAQuestionIsOn_ShouldKeepEveryOptionInItsPlace()
    {
        var quiz = await CreateAsync();
        await Quiz.OpenAsync(await Quiz.RunAsync(quiz.SlideId, quiz.SessionId), 1);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(quiz.Deck, true, "en", "th");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var before = (await SlideCalls.SlidesAsync(agent, quiz.Deck))[LiveQuestion.SLIDE - 1];
        object Call(long revision, string path) => new
        {
            deck = quiz.Deck,
            language = "th",
            slides = new[] { new { slide = LiveQuestion.SLIDE, revision, lines = new Dictionary<string, string> { [path] = "ผู้จัดการ" } } },
        };

        (await SlideCalls.ErrorAsync(agent, "translate_slides", Call(before.GetProperty("revision").GetInt64(), "/questions/0/options/3")))
            .ShouldContain("/questions/0/options/3 is not a line on this slide");
        await SlideCalls.OkAsync(agent, "translate_slides", Call(before.GetProperty("revision").GetInt64(), "/questions/0/options/0"));

        var after = (await SlideCalls.SlidesAsync(agent, quiz.Deck))[LiveQuestion.SLIDE - 1];
        after.GetProperty("slots").GetRawText().ShouldBe(before.GetProperty("slots").GetRawText());
        var lines = (await SlideCalls.OkAsync(agent, "get_deck", new { deck = quiz.Deck, language = "th" }))
            .GetProperty("slides")[LiveQuestion.SLIDE - 1].GetRawText();
        lines.ShouldContain("/questions/0/options/2");
        lines.ShouldNotContain("/questions/0/options/3");
    }

    [Test]
    public async Task Update_WhenCorrectChanges_ShouldMoveThePoints()
    {
        var quiz = await CreateAsync();
        var run = await Quiz.RunAsync(quiz.SlideId, quiz.SessionId);
        var noor = await Quiz.PlayerAsync(quiz.SessionId, "guest-noor", "Noor");
        var aiko = await Quiz.PlayerAsync(quiz.SessionId, "guest-aiko", "Aiko");
        // Question 1 was run twice: the first round is history.
        var replaced = await Quiz.OpenAsync(run, 1);
        await Quiz.CloseAsync(replaced.Id, shown: true);
        Clock.Advance(TimeSpan.FromSeconds(1));
        var counting = await Quiz.OpenAsync(run, 1);
        await Quiz.AnswerAsync(counting.Id, "guest-noor", pick: 0, elapsedMs: 1000);
        await Quiz.AnswerAsync(counting.Id, "guest-aiko", pick: 1, elapsedMs: 1000);
        await Quiz.CloseAsync(counting.Id, shown: true);
        var before = await StandingsAsync(run);
        before.Single(s => s.Player == noor.Id).Points.ShouldBe(950);
        before.Single(s => s.Player == aiko.Id).Points.ShouldBe(0);
        var refreshes = Relay.RefreshedFor(quiz.Deck);

        (await EditAsync(quiz, Slots(), new { correct = new[] { 2, 2, 1 } })).ShouldBeNull();

        var after = await StandingsAsync(run);
        after.Single(s => s.Player == noor.Id).Points.ShouldBe(0);
        after.Single(s => s.Player == aiko.Id).Points.ShouldBe(950);
        var rounds = await RoundsAsync(run);
        rounds.Select(r => r.Correct).ShouldBe([1, 2]);
        (await RevisionAsync(run)).ShouldBe(run.Revision + 1);
        Changes.MarkedFor(quiz.Deck).ShouldBe([LiveQuestion.SLIDE]);
        Relay.RefreshedFor(quiz.Deck).ShouldBe(refreshes + 1);
        Published.PublishedFor(quiz.Deck).ShouldBe([LiveQuestion.SLIDE]);
    }

    // A phone on a leaderboard or the final result is sent nothing new by a correction, so the push is what has it read.
    [TestCase(QuizStepStage.Board)]
    [TestCase(QuizStepStage.Winners)]
    public async Task Update_WhenCorrectChangesOnAStandingsScreen_ShouldPushTheAudienceState(QuizStepStage stage)
    {
        var quiz = await CreateAsync();
        await PlayAsync(quiz);
        using var slots = JsonDocument.Parse(QuizRowSeed.SLOTS);
        var steps = QuizSteps.Of(slots.RootElement).ToList();
        // The winners with all three places shown are the last step.
        var step = stage == QuizStepStage.Board ? steps.FindIndex(s => s.Stage == stage) : steps.Count - 1;
        steps[step].Stage.ShouldBe(stage);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.QuizRuns.Where(r => r.SlideId == quiz.SlideId).ExecuteUpdateAsync(s => s.SetProperty(r => r.Step, step));
        }
        var refreshes = Relay.RefreshedFor(quiz.Deck);

        (await EditAsync(quiz, Slots(), new { correct = new[] { 2, 2, 1 } })).ShouldBeNull();

        Relay.RefreshedFor(quiz.Deck).ShouldBe(refreshes + 1);
    }

    [Test]
    public async Task Update_WhenTheQuizBecomesAnotherLayout_ShouldForgetItsSettings()
    {
        var quiz = await CreateAsync();

        (await quiz.EditAsync("""{"headline":"Keep","items":["One","Two"]}""", "bullets")).ShouldBeNull();
        (await ColumnAsync(quiz)).ShouldBeNull();

        (await quiz.EditAsync(QuizRowSeed.SLOTS, "quiz")).ShouldBe("quiz.correct: expected 3 numbers, one per question");
        (await EditAsync(quiz, QuizRowSeed.SLOTS, new { correct = new[] { 3, 1, 2 } }, "quiz")).ShouldBeNull();
        (await StoredAsync(quiz)).Correct.ShouldBe([3, 1, 2]);
    }

    [Test]
    public async Task Update_WhenTheQuizBecomesAPollAndBack_ShouldAskForTheCorrectAnswersAgain()
    {
        var quiz = await CreateAsync();

        (await quiz.EditAsync("""{"question":"Ready?","options":["Yes","No"]}""", "poll")).ShouldBeNull();
        (await ColumnAsync(quiz)).ShouldBeNull();

        (await quiz.EditAsync(QuizRowSeed.SLOTS, "quiz")).ShouldBe("quiz.correct: expected 3 numbers, one per question");
    }

    [Test]
    public async Task Update_WhenAPollIsGivenAQuiz_ShouldBeRefused()
    {
        var quiz = await CreateAsync();

        (await EditAsync(quiz, """{"question":"Ready?","options":["Yes","No"]}""", new { limit = 30 }, "poll")).ShouldBe("quiz: only on a quiz slide");
    }

    private async Task<LiveQuestion> CreateAsync()
    {
        var quiz = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        await Quiz.QuizAsync(quiz.SlideId);
        return quiz with { Layout = "quiz" };
    }

    // Question 1 played and closed, so the run has an opened round and none is on.
    private async Task PlayAsync(LiveQuestion quiz)
    {
        var run = await Quiz.RunAsync(quiz.SlideId, quiz.SessionId);
        await Quiz.CloseAsync((await Quiz.OpenAsync(run, 1)).Id);
    }

    // update_slide on the quiz slide with a quiz object: the tool's error, or null when it was saved.
    private async Task<string?> EditAsync(LiveQuestion slide, string slots, object? quiz, string layout = "quiz")
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var revision = (await SlideCalls.SlidesAsync(agent, slide.Deck))[LiveQuestion.SLIDE - 1].GetProperty("revision").GetInt64();
        using var parsed = JsonDocument.Parse(slots);
        var (isError, json) = await agent.CallToolAsync("update_slide",
            new { deck = slide.Deck, slide = LiveQuestion.SLIDE, revision, slots = parsed.RootElement, layout, quiz });
        return isError ? json.GetString() : null;
    }

    private static string Slots(Action<JsonNode>? change = null)
    {
        var root = JsonNode.Parse(QuizRowSeed.SLOTS)!;
        change?.Invoke(root);
        return root.ToJsonString();
    }

    private static void Swap(JsonArray list, int first, int second)
    {
        var (one, two) = (list[first]!.DeepClone(), list[second]!.DeepClone());
        list[first] = two;
        list[second] = one;
    }

    private static JsonArray Questions(JsonNode root) => root["questions"]!.AsArray();

    // Sets the text at a path such as $.questions[0].options[1].
    private static void SetAt(JsonNode root, string path, string text)
    {
        var parts = path[2..].Split(['.', '[', ']'], StringSplitOptions.RemoveEmptyEntries);
        var node = parts[..^1].Aggregate(root, (at, part) => int.TryParse(part, out var index) ? at[index]! : at[part]!);
        if (int.TryParse(parts[^1], out var last))
        {
            node[last] = text;
        }
        else
        {
            node[parts[^1]] = text;
        }
    }

    private async Task<string?> ColumnAsync(LiveQuestion quiz)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Polls.Where(p => p.SlideId == quiz.SlideId).Select(p => p.Quiz).SingleAsync();
    }

    private async Task<QuizSettings> StoredAsync(LiveQuestion quiz) => QuizSettings.Read((await ColumnAsync(quiz))!)!;

    private async Task<IReadOnlyList<PollRound>> RoundsAsync(QuizRun run)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.AsNoTracking().Where(r => r.QuizRunId == run.Id).OrderBy(r => r.Number).ToListAsync();
    }

    private async Task<int> RevisionAsync(QuizRun run)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.QuizRuns.Where(r => r.Id == run.Id).Select(r => r.Revision).SingleAsync();
    }

    private async Task<IReadOnlyList<QuizStanding>> StandingsAsync(QuizRun run)
    {
        var rounds = await RoundsAsync(run);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ids = rounds.Select(r => r.Id).ToList();
        var answers = await db.PollAnswers.AsNoTracking().Where(a => ids.Contains(a.RoundId)).ToListAsync();
        var players = await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == run.SessionId).ToListAsync();
        return QuizStandings.Of(QuizCounting.Rounds(rounds, answers, players), QuizCounting.Entrants(players), run.Scoring);
    }
}

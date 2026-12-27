using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// Names (C8, C7's players and rename) through the public routes, over the real QuizPlayers, with the quiz's rows read back.
[TestFixture]
public class QuizNameTests : PollTestFixture
{
    private FakeQuizChanges Changes => Factory.Services.GetRequiredService<FakeQuizChanges>();

    private QuizRowSeed Quiz => new(Factory.Services);

    private readonly FailingRaise _failing = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizChanges.AddTo(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_failing));
    }

    // Every request comes from the same address, so each test gets new windows of the limits.
    [SetUp]
    public void NewWindow() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task Name_WhenTaken_ShouldSuggestAnother()
    {
        var seeded = await SeedQuizAsync();
        await using var first = await SeatedAsync(seeded);
        await using var second = await SeatedAsync(seeded);
        (await NameAsync(first, seeded, "  Ploy  ")).GetProperty("name").GetString().ShouldBe("Ploy");

        var refused = await SendNameAsync(second, seeded, "ＰＬＯＹ");

        refused.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await BodyAsync(refused);
        body.GetProperty("error").GetString().ShouldBe("name_taken");
        body.GetProperty("suggestion").GetString().ShouldBe("ＰＬＯＹ 2");
        (await PlayersAsync(seeded)).ShouldHaveSingleItem().GuestId.ShouldBe(first.GuestId);
        (await NameAsync(second, seeded, "Ploy 2")).GetProperty("name").GetString().ShouldBe("Ploy 2");
        await using var third = await SeatedAsync(seeded);
        (await BodyAsync(await SendNameAsync(third, seeded, "ploy"))).GetProperty("suggestion").GetString().ShouldBe("ploy 3");
        (await NameAsync(first, seeded, "Ploy")).GetProperty("name").GetString().ShouldBe("Ploy");
        (await NameAsync(first, seeded, "PLOY")).GetProperty("name").GetString().ShouldBe("PLOY");
    }

    [TestCase("shit", "name_refused")]
    [TestCase(null, "name_required")]
    [TestCase(" \u200B ", "name_required")]
    [TestCase("abcdefghijklmnopqrstu", "name_too_long")]
    public async Task Name_WhenOnTheWordList_ShouldBeRefused(string? name, string code)
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        await using var guest = await SeatedAsync(seeded);

        var response = await SendNameAsync(guest, seeded, name);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe(code);
        (await PlayersAsync(seeded)).ShouldBeEmpty();
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision);
        Changes.MarkedFor(seeded.DeckId).ShouldBeEmpty();
    }

    [Test]
    public async Task Name_WhenTheRoomCanSeeIt_ShouldRaiseTheCurrentRunAndMarkItsSlide()
    {
        var seeded = await SeedQuizAsync();
        var earlier = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var current = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId, number: 2);
        await using var guest = await SeatedAsync(seeded);

        await NameAsync(guest, seeded, "Ploy");
        await NameAsync(guest, seeded, "Noor");

        (await RevisionAsync(current.Id)).ShouldBe(current.Revision + 2);
        (await RevisionAsync(earlier.Id)).ShouldBe(earlier.Revision);
        Changes.MarkedFor(seeded.DeckId).ShouldBe([seeded.Slide, seeded.Slide]);
    }

    [Test]
    public async Task Name_WhenTellingTheRoomFails_ShouldTellItOnTheNextTry()
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        await using var guest = await SeatedAsync(seeded);
        _failing.Once();

        var failed = await SendNameAsync(guest, seeded, "Ploy");

        failed.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        (await PlayersAsync(seeded)).ShouldHaveSingleItem().Name.ShouldBe("Ploy");
        Changes.MarkedFor(seeded.DeckId).ShouldBeEmpty();
        await NameAsync(guest, seeded, "Ploy");
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision + 1);
        Changes.MarkedFor(seeded.DeckId).ShouldBe([seeded.Slide]);
    }

    // QuizRowSeed's steps: 0 the start, 2 question 2, 3 the leaderboard.
    [TestCase(0, 1)]
    [TestCase(2, 2)]
    [TestCase(3, null)]
    public async Task Name_WhenTheRowIsMade_ShouldSayWhereTheQuizWas(int step, int? fromQuestion)
    {
        var seeded = await SeedQuizAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.Slide, step));
        await using var guest = await SeatedAsync(seeded);

        await NameAsync(guest, seeded, "Ploy");

        var player = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        player.FromQuestion.ShouldBe(fromQuestion);
        player.Assigned.ShouldBeFalse();
    }

    [Test]
    public async Task Name_WhenNoQuizIsOnScreen_ShouldSayNothingOfIt()
    {
        var seeded = await SeedQuizAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        await using var guest = await SeatedAsync(seeded);

        await NameAsync(guest, seeded, "Ploy");

        (await PlayersAsync(seeded)).ShouldHaveSingleItem().FromQuestion.ShouldBeNull();
    }

    [Test]
    public async Task Rename_ShouldKeepThePointsAndRefuseTheOldName()
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId, step: 1);
        await using var guest = await SeatedAsync(seeded);
        await NameAsync(guest, seeded, "Ploy");
        var round = await Quiz.OpenAsync(run, 1);
        await Quiz.AnswerAsync(round.Id, guest.GuestId, pick: 0, elapsedMs: 5000);
        await Quiz.CloseAsync(round.Id);
        var before = await StandingAsync(seeded);
        var player = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        var revision = await RevisionAsync(run.Id);

        var response = await RenameAsync(seeded, player.Id.ToString());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetProperty("slide").GetInt32().ShouldBe(seeded.Slide);
        var renamed = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        renamed.Name.ShouldNotBe("Ploy");
        renamed.Renamed.ShouldBeTrue();
        renamed.RefusedKeys.ShouldBe(["ploy"]);
        before.Points.ShouldBePositive();
        (await StandingAsync(seeded)).ShouldBe(before);
        (await RevisionAsync(run.Id)).ShouldBe(revision + 1);
        (await BodyAsync(await SendNameAsync(guest, seeded, "pLOY"))).GetProperty("error").GetString().ShouldBe("name_refused");

        (await NameAsync(guest, seeded, "Noor")).GetProperty("name").GetString().ShouldBe("Noor");
        var picked = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        picked.Renamed.ShouldBeFalse();
        picked.RefusedKeys.ShouldBe(["ploy"]);
        // The refusal is this person's own: anyone else may have the name.
        await using var other = await SeatedAsync(seeded);
        (await NameAsync(other, seeded, "Ploy")).GetProperty("name").GetString().ShouldBe("Ploy");
    }

    // Nobody has the refused name, and it is still not offered to the person it was taken from.
    [Test]
    public async Task Name_WhenTheNextNumberWasTakenFromThem_ShouldSuggestTheOneAfter()
    {
        var seeded = await SeedQuizAsync();
        await using var guest = await SeatedAsync(seeded);
        await using var other = await SeatedAsync(seeded);
        await NameAsync(guest, seeded, "Ploy 2");
        await RenameAsync(seeded, (await PlayersAsync(seeded)).ShouldHaveSingleItem().Id.ToString());
        await NameAsync(other, seeded, "Ploy");

        var response = await SendNameAsync(guest, seeded, "Ploy");

        (await BodyAsync(response)).GetProperty("suggestion").GetString().ShouldBe("Ploy 3");
    }

    [Test]
    public async Task Rename_WhenThePlayerIsNotOfThisSession_ShouldBeNotFound()
    {
        var seeded = await SeedQuizAsync();
        var elsewhere = await SeedQuizAsync();
        var stranger = await Quiz.PlayerAsync(elsewhere.SessionId, "guest-elsewhere", "Marcus");

        var responses = new[]
        {
            await RenameAsync(seeded, stranger.Id.ToString()),
            await RenameAsync(seeded, "nobody"),
        };

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.NotFound, HttpStatusCode.NotFound]);
        (await PlayersAsync(elsewhere)).ShouldHaveSingleItem().Name.ShouldBe("Marcus");
    }

    [Test]
    public async Task Players_WhenTheDeckIsNotLive_ShouldBeNotLive()
    {
        var seeded = await SeedQuizAsync();
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest-1", "Ploy");
        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();

        var responses = new[] { await ListAsync(seeded), await RenameAsync(seeded, player.Id.ToString()) };

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.Conflict, HttpStatusCode.Conflict]);
        (await BodyAsync(responses[0])).GetProperty("error").GetString().ShouldBe("not_live");
    }

    [Test]
    public async Task Players_WhenTheSlideIsNotAQuiz_ShouldBeNotFound()
    {
        var seeded = await SeedPollAsync();

        var responses = new[] { await ListAsync(seeded), await RenameAsync(seeded, Guid.NewGuid().ToString()) };

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.NotFound, HttpStatusCode.NotFound]);
    }

    [Test]
    public async Task Players_ShouldNotHoldGuestIds()
    {
        var seeded = await SeedQuizAsync();
        await using var first = await SeatedAsync(seeded);
        await using var second = await SeatedAsync(seeded);
        await NameAsync(first, seeded, "Ploy");
        Clock.Advance(TimeSpan.FromSeconds(1));
        await NameAsync(second, seeded, "Noor");

        var response = await ListAsync(seeded);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var text = await response.Content.ReadAsStringAsync();
        var body = JsonSerializer.Deserialize<JsonElement>(text);
        var listed = body.GetProperty("players").EnumerateArray().ToList();
        listed.Select(p => p.GetProperty("name").GetString()).ShouldBe(["Noor", "Ploy"]);
        var ids = (await PlayersAsync(seeded)).Select(p => p.Id.ToString()).ToList();
        listed.Select(p => p.GetProperty("player").GetString()!).ShouldBe(ids, ignoreOrder: true);
        body.GetProperty("more").GetInt32().ShouldBe(0);
        text.ShouldNotContain(first.GuestId);
        text.ShouldNotContain(second.GuestId);
    }

    [Test]
    public async Task Players_WhenMoreThanAreListed_ShouldCountTheRest()
    {
        var seeded = await SeedQuizAsync();
        await SeedNamesAsync(seeded.SessionId, Enumerable.Range(0, QuizPlayers.LISTED + 3).Select(i => $"Player {i}"));

        var body = await BodyAsync(await ListAsync(seeded));

        body.GetProperty("players").GetArrayLength().ShouldBe(QuizPlayers.LISTED);
        body.GetProperty("more").GetInt32().ShouldBe(3);
    }

    [Test]
    public async Task Name_WhenTooManyTries_ShouldBeLimited()
    {
        var seeded = await SeedQuizAsync();
        await using var guest = await SeatedAsync(seeded);
        for (var i = 0; i < QuizNameLimiter.NAMES_PER_MINUTE; i++)
        {
            (await SendNameAsync(guest, seeded, i == 0 ? "shit" : "Ploy")).StatusCode.ShouldNotBe(HttpStatusCode.TooManyRequests);
        }

        var response = await SendNameAsync(guest, seeded, "Noor");

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("too_many_attempts");
        (await PlayersAsync(seeded)).ShouldHaveSingleItem().Name.ShouldBe("Ploy");
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await SendNameAsync(guest, seeded, "Noor")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Suggestion_WhenAskedTooOften_ShouldBeLimitedAndStoreNothing()
    {
        var seeded = await SeedQuizAsync();
        await using var guest = await SeatedAsync(seeded);
        for (var i = 0; i < QuizNameLimiter.SUGGESTIONS_PER_MINUTE; i++)
        {
            var given = await SuggestionAsync(guest, seeded);
            given.StatusCode.ShouldBe(HttpStatusCode.OK);
        }

        var response = await SuggestionAsync(guest, seeded);

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await PlayersAsync(seeded)).ShouldBeEmpty();
    }

    [Test]
    public async Task Suggestion_WhenEveryPairIsTaken_ShouldAddANumber()
    {
        var seeded = await SeedQuizAsync();
        var pairs = QuizSuggestions.Adjectives.SelectMany(adjective => QuizSuggestions.Animals.Select(animal => $"{adjective} {animal}")).ToList();
        await SeedNamesAsync(seeded.SessionId, pairs);
        await using var guest = await SeatedAsync(seeded);

        var name = (await BodyAsync(await SuggestionAsync(guest, seeded))).GetProperty("name").GetString()!;

        name.ShouldEndWith(" 2");
        pairs.ShouldContain(name[..^2]);
        (await NameAsync(guest, seeded, name)).GetProperty("name").GetString().ShouldBe(name);
    }

    private async Task<SeededPoll> SeedQuizAsync()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        return seeded;
    }

    // A guest that has joined the live session, as the join page does.
    private async Task<GuestClient> SeatedAsync(SeededPoll seeded)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", seeded.Code);
        return guest;
    }

    private static Task<HttpResponseMessage> SendNameAsync(GuestClient guest, SeededPoll seeded, string? name)
        => guest.PutPathAsync($"/api/join/{seeded.Code}/quiz/name", new { name });

    private static async Task<JsonElement> NameAsync(GuestClient guest, SeededPoll seeded, string name)
    {
        var response = await SendNameAsync(guest, seeded, name);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await BodyAsync(response);
    }

    private static Task<HttpResponseMessage> SuggestionAsync(GuestClient guest, SeededPoll seeded)
        => guest.GetPathAsync($"/api/join/{seeded.Code}/quiz/suggestion");

    private Task<HttpResponseMessage> ListAsync(SeededPoll seeded)
        => Client.GetAsync($"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/players");

    private Task<HttpResponseMessage> RenameAsync(SeededPoll seeded, string player)
        => Client.PostAsync($"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/players/{player}/rename", null);

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    private async Task<T> DbAsync<T>(Func<AppDbContext, Task<T>> act)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await act(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task<List<QuizPlayer>> PlayersAsync(SeededPoll seeded)
        => DbAsync(db => db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == seeded.SessionId).ToListAsync());

    private Task<int> RevisionAsync(Guid runId)
        => DbAsync(db => db.QuizRuns.AsNoTracking().Where(r => r.Id == runId).Select(r => r.Revision).SingleAsync());

    private Task<int> SeedNamesAsync(Guid sessionId, IEnumerable<string> names) => DbAsync(db =>
    {
        db.QuizPlayers.AddRange(names.Select((name, i) => new QuizPlayer
        {
            Id = Guid.NewGuid(),
            SessionId = sessionId,
            GuestId = $"seeded-{i}",
            Name = name,
            NameKey = QuizNames.KeyOf(name),
            CreatedAt = Clock.GetUtcNow(),
        }));
        return db.SaveChangesAsync();
    });

    // The one player's standing, as the quiz counts it.
    private Task<QuizStanding> StandingAsync(SeededPoll seeded) => DbAsync(async db =>
    {
        var rounds = await db.PollRounds.AsNoTracking().Where(r => r.SessionId == seeded.SessionId).ToListAsync();
        var ids = rounds.Select(r => r.Id).ToList();
        var answers = await db.PollAnswers.AsNoTracking().Where(a => ids.Contains(a.RoundId)).ToListAsync();
        var players = await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == seeded.SessionId).ToListAsync();
        return QuizStandings.Of(QuizCounting.Rounds(rounds, answers, players), QuizCounting.Entrants(players), QuizScoringMode.Speed).Single();
    });
    // Fails the next write of a run, once armed: what comes after a name's commit.
    private sealed class FailingRaise : DbCommandInterceptor
    {
        private int _armed;

        public void Once() => _armed = 1;

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            => command.CommandText.Contains("UPDATE \"QuizRuns\"", StringComparison.Ordinal) && Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new InvalidOperationException("The raise failed.")
                : ValueTask.FromResult(result);
    }
}

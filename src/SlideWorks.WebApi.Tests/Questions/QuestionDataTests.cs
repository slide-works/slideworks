using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What a question adds to the poll's rows (SW-10 C2, C4): an answer's values, a round's shape and its Final's results.
// Rows are written by PollRowSeed on a poll slide made a question.
[TestFixture]
public class QuestionDataTests : PollTestFixture
{
    private const string RANKING = """{"question":"What first?","items":["Tests","Deploys","Tickets"]}""";

    [Test]
    public async Task Values_WhenStored_ShouldKeepTheirOrder()
    {
        var seeded = await SeedPollAsync();
        await Rows.LayoutAsync(seeded.SlideId, "ranking", RANKING);
        var round = await Rows.RoundAsync(seeded.SlideId, seeded.SessionId);

        await Rows.ValuesAsync(round.Id, "guest-1", 2, 0, 1);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await db.PollAnswers.AsNoTracking().SingleAsync(a => a.RoundId == round.Id);
        stored.Values.ShouldBe([2, 0, 1]);
        stored.Picks.ShouldBeEmpty();
        (await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id)).Shape.ShouldBe("ranking:3:order");
    }

    [Test]
    public async Task Values_WhenAPollAnswers_ShouldBeNullAsItsShapeIs()
    {
        var seeded = await SeedPollAsync();
        var round = await Rows.RoundAsync(seeded.SlideId, seeded.SessionId);

        await Rows.AnswerAsync(round.Id, "guest-1", 1);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.PollAnswers.AsNoTracking().SingleAsync(a => a.RoundId == round.Id)).Values.ShouldBeNull();
        (await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id)).Shape.ShouldBeNull();
    }

    [Test]
    public async Task Answer_WhenZero_ShouldBeKept()
    {
        var seeded = await SeedPollAsync();

        await Rows.SettingsAsync(seeded.SlideId, PollSettings.Default with { Answer = 0 });

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await db.Polls.AsNoTracking().SingleAsync(p => p.SlideId == seeded.SlideId);
        stored.Answer.ShouldBe(0);
        stored.ToSettings().Answer.ShouldBe(0);
    }

    [Test]
    public async Task Final_WhenAQuestionClosed_ShouldReadItsResultsAndGuessesBack()
    {
        var seeded = await SeedPollAsync();
        await Rows.LayoutAsync(seeded.SlideId, "scales", """{"question":"Q","statements":["A"]}""");
        var round = await Rows.RoundAsync(seeded.SlideId, seeded.SessionId);
        await Rows.ValuesAsync(round.Id, "guest-1", 4);
        await Rows.ValuesAsync(round.Id, "guest-2", 5);
        await Rows.CloseAsync(round.Id, joinedAtClose: 2);
        await using (var write = Factory.Services.CreateAsyncScope())
        {
            var context = write.ServiceProvider.GetRequiredService<AppDbContext>();
            var tracked = await context.PollRounds.SingleAsync(r => r.Id == round.Id);
            tracked.Final = tracked.Final! with { Guesses = [3, 7] };
            await context.SaveChangesAsync();
        }

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var final = (await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id)).Final!;

        final.Options.ShouldBe(["A"]);
        final.Counts.ShouldBeEmpty();
        final.Answered.ShouldBe(2);
        final.Guesses.ShouldBe([3, 7]);
        var row = final.Results.ShouldBeOfType<QuestionResults.Scales>().Rows.ShouldHaveSingleItem();
        row.Average.ShouldBe(4.5m);
        row.Counts.ShouldBe([0, 0, 0, 1, 1]);
    }
}

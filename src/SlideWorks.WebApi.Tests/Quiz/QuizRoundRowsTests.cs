using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// QuizRoundRows: the one read of a session's unclosed quiz round.
[TestFixture]
public class QuizRoundRowsTests : PollTestFixture
{
    [Test]
    public async Task Unclosed_ShouldFindTheScheduledOrOpenQuizRoundOnly()
    {
        var seeded = await SeedPollAsync();
        var quiz = new QuizRowSeed(Factory.Services);
        await quiz.QuizAsync(seeded.SlideId);
        var run = await quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var none = await UnclosedAsync(seeded.SessionId);
        var scheduled = await quiz.ScheduledAsync(run, 1, Clock.GetUtcNow().AddSeconds(3));
        var whileScheduled = await UnclosedAsync(seeded.SessionId);
        await quiz.CloseAsync(scheduled.Id);
        var open = await quiz.OpenAsync(run, 2);

        var whileOpen = await UnclosedAsync(seeded.SessionId);

        none.ShouldBeNull();
        whileScheduled.ShouldBe(scheduled.Id);
        whileOpen.ShouldBe(open.Id);
        (await UnclosedAsync(Guid.NewGuid())).ShouldBeNull();
    }

    private async Task<Guid?> UnclosedAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<QuizRoundRows>().UnclosedAsync(sessionId))?.Id;
    }
}

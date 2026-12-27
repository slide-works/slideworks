using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// The app's own deadline service opens a quiz's question and closes it: the quiz's source is registered with it.
[TestFixture]
public class QuizRoundHostedTests : PollTestFixture
{
    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeAudienceRelay.AddTo(services);
        FakePollPublisher.AddTo(services);
        FakeQuizViews.AddTo(services);
    }

    [Test]
    public async Task Host_WhenTheTimeComes_ShouldOpenAndThenCloseTheQuestion()
    {
        var seeded = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(seeded.SlideId);
        Presentations.Set(Realtime.SettablePresentations.At(seeded.DeckId, seeded.Slide, 1));
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<IQuizRounds>().ArriveAsync(seeded.DeckId, seeded.Slide, 1);
        }

        var opened = await UntilAsync(seeded, TimeSpan.FromSeconds(3), r => r.OpenedAt != null, "the question to open");
        var closed = await UntilAsync(seeded, TimeSpan.FromSeconds(20) + RoundDeadlines.Grace, r => r.ClosedAt != null, "the question to close");

        opened.ClosedAt.ShouldBeNull();
        closed.Final.ShouldNotBeNull();
    }

    private async Task<PollRound> UntilAsync(SeededPoll seeded, TimeSpan later, Func<PollRound, bool> reached, string what)
    {
        Clock.Advance(later);
        PollRound? round = null;
        await Bounded.UntilAsync(
            async () =>
            {
                await using var scope = Factory.Services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                round = await db.PollRounds.AsNoTracking().SingleAsync(r => r.SessionId == seeded.SessionId && r.Kind == PollKind.Quiz);
                return reached(round);
            },
            what);
        return round!;
    }
}

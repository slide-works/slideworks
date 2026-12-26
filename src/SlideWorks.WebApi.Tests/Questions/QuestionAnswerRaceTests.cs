using System.Net;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Questions;

// A question round that closes after an answer has passed its checks and before the writer commits it (SW-10 C2). The real
// writer, behind a gate that holds the call on its way in.
[TestFixture]
[CancelAfter(60000)]
public class QuestionAnswerRaceTests : PollTestFixture
{
    private readonly Gate _gate = new();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.Decorate<IRoundValuesWriter>((_, inner) => new GatedValuesWriter(inner, _gate));

    [TearDown]
    public void ReleaseTheWriter() => _gate.Release();

    [Test]
    public async Task Put_WhenTheRoundClosesBeforeTheCommit_ShouldBeStaleAndStoreNothing()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<System.Text.Json.JsonElement>("JoinAudience", question.Slide.Code);
        _gate.Arm("write");

        var answer = guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 4, 3 }, revision = 0 });
        await _gate.EnteredAsync();
        var closed = await Rows.CloseAsync(question.Round.Id, 1);
        _gate.Release();

        (await answer).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        closed.Final!.Answered.ShouldBe(0);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == question.Round.Id).ToListAsync()).ShouldBeEmpty();
    }

    private sealed class GatedValuesWriter(IRoundValuesWriter inner, Gate gate) : IRoundValuesWriter
    {
        public async Task<RoundWrite> ReplaceValuesAsync(PollRoundRef round, string guestId, IReadOnlyList<int> values, int expectedRevision, DateTimeOffset? arrived = null)
        {
            await gate.PassAsync("write");
            return await inner.ReplaceValuesAsync(round, guestId, values, expectedRevision, arrived);
        }
    }
}

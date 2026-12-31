using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The quick poll table and the helpers over it (SW-619 C1): one current quick poll per session, a quick poll's rows have
// no slide, closing a round, and when a quick poll is kept.
[TestFixture]
public class QuickPollRowsTests : PollTestFixture
{
    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task QuickPoll_WhenOneIsCurrent_ShouldRefuseASecondInTheSession()
    {
        var seeded = await SeedPollAsync();
        var first = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide);

        var second = await Should.ThrowAsync<DbUpdateException>(() => Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide));

        second.InnerException.ShouldBeRefusedBy("UNIQUE constraint failed: QuickPolls.SessionId", DbRefusal.Unique("IX_QuickPolls_SessionId_Current"));
        await InScopeAsync(async (rows, _) => (await rows.CurrentAsync(seeded.SessionId))!.Id.ShouldBe(first.Id));
    }

    [Test]
    public async Task QuickPoll_WhenTheLastOneIsDismissed_ShouldAllowAnother()
    {
        var seeded = await SeedPollAsync();
        var first = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide);
        await Quick.DismissAsync(first.Id);

        var second = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide, QuickPreset.Number);

        await InScopeAsync(async (rows, _) =>
        {
            (await rows.CurrentAsync(seeded.SessionId))!.Id.ShouldBe(second.Id);
            (await rows.FindAsync(seeded.DeckId, first.Id))!.DismissedAt.ShouldNotBeNull();
            (await rows.FindAsync("another-deck", first.Id)).ShouldBeNull();
        });
    }

    [Test]
    public async Task QuickPoll_WhenItsPollHasASlide_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Polls.Add(new Poll
        {
            Id = Guid.NewGuid(),
            Kind = PollKind.Quick,
            SlideId = await db.Slides.Where(s => s.DeckId == seeded.DeckId && s.Position == seeded.OtherSlide - 1).Select(s => s.Id).SingleAsync(),
            DeckId = seeded.DeckId,
            Pick = PollPick.One,
            Results = PollResults.Live,
            Opens = PollOpens.Manual,
            Privacy = PollPrivacy.Private,
        });

        var refused = await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());

        refused.InnerException.ShouldBeRefusedBy("CHECK constraint failed: CK_Polls_Kind_SlideId", DbRefusal.Check("CK_Polls_Kind_SlideId"));
    }

    [Test]
    public async Task CloseOpenRound_WhenAChoiceRoundIsOpen_ShouldCloseItWithItsCounts()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide);
        var round = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(round.Id, "guest-1", 1);

        var first = await CloseOpenAsync(seeded.DeckId, quick.Id);
        var second = await CloseOpenAsync(seeded.DeckId, quick.Id);

        (first, second).ShouldBe((true, false));
        await InScopeAsync(async (rows, _) =>
        {
            var closed = (await rows.RoundsAsync(quick.Id)).ShouldHaveSingleItem();
            closed.ClosedAt.ShouldNotBeNull();
            closed.JoinedAtClose.ShouldNotBeNull();
            closed.Final!.Options.ShouldBe(["Yes", "No"]);
            closed.Final.Counts.ShouldBe([0, 1]);
            closed.Final.Answered.ShouldBe(1);
        });
    }

    [TestCase(QuickPreset.Rating, 4)]
    [TestCase(QuickPreset.Number, 38)]
    public async Task CloseOpenRound_WhenAQuestionRoundIsOpen_ShouldCountItByItsType(QuickPreset preset, int value)
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide, preset);
        var round = await Quick.RoundAsync(quick.Id);
        await Rows.ValuesAsync(round.Id, "guest-1", value);

        await CloseOpenAsync(seeded.DeckId, quick.Id);

        await InScopeAsync(async (rows, _) =>
        {
            var final = (await rows.RoundsAsync(quick.Id)).ShouldHaveSingleItem().Final!;
            final.Answered.ShouldBe(1);
            final.Results.ShouldNotBeNull();
        });
    }

    [Test]
    public async Task CloseAsync_WhenTheRoundIsAlreadyClosed_ShouldChangeNothing()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide);
        var round = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(round.Id, "guest-1", 0);
        var closed = await Quick.CloseAsync(round.Id, joinedAtClose: 7);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        // A copy from before the close, as a caller that read the round before taking the lock holds.
        var stale = await db.PollRounds.SingleAsync(r => r.Id == round.Id);
        stale.ClosedAt = null;
        var answered = await scope.ServiceProvider.GetRequiredService<RoundClosing>().CloseAsync(stale, quick.Layout, quick.SlotsJson);
        await transaction.CommitAsync();

        answered.ShouldBe(1);
        var stored = await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id);
        (stored.ClosedAt, stored.JoinedAtClose).ShouldBe((closed.ClosedAt, 7));
    }

    [Test]
    public async Task IsKept_WhenOnlyALaterRoundHasAnswers_ShouldBeTrue()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide);
        var first = await Quick.RoundAsync(quick.Id);
        await Quick.CloseAsync(first.Id);
        await InScopeAsync(async (rows, _) => (await rows.IsKeptAsync(quick)).ShouldBeFalse());

        var second = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(second.Id, "guest-1", 0);
        await InScopeAsync(async (rows, _) => (await rows.IsKeptAsync(quick)).ShouldBeFalse());
        await Quick.CloseAsync(second.Id);

        await InScopeAsync(async (rows, _) =>
        {
            (await rows.IsKeptAsync(quick)).ShouldBeTrue();
            (await rows.RoundsAsync(quick.Id)).Select(r => (r.Id, r.Number)).ShouldBe([(first.Id, 1), (second.Id, 2)]);
        });
    }

    private async Task<bool> CloseOpenAsync(string deckId, Guid quickId)
    {
        var closed = false;
        await InScopeAsync(async (rows, db) =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            closed = await rows.CloseOpenRoundAsync((await rows.FindAsync(deckId, quickId))!);
            await transaction.CommitAsync();
        });
        return closed;
    }

    private async Task InScopeAsync(Func<QuickPollRows, AppDbContext, Task> act)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await act(scope.ServiceProvider.GetRequiredService<QuickPollRows>(), scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}

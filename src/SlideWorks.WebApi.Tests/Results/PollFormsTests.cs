using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The form a poll round's answers took (SW-12 K3): PollForms' rule for one round, and its read of a talk's rounds from
// rows seeded as the app stores them, and as it stored them before rounds kept their form.
[TestFixture]
public class PollFormsTests : PollTestFixture
{
    private static PollSettings Taking(PollAnswersForm form) => PollSettings.Default with { Answers = form };

    [TestCase(true, null, false, PollAnswersForm.Cloud, PollAnswersForm.Cloud)]
    [TestCase(true, null, true, PollAnswersForm.Choice, PollAnswersForm.Choice)]
    [TestCase(false, PollAnswersForm.Text, true, PollAnswersForm.Cloud, PollAnswersForm.Text)]
    [TestCase(false, PollAnswersForm.Choice, false, PollAnswersForm.Text, PollAnswersForm.Choice)]
    [TestCase(false, null, false, PollAnswersForm.Cloud, PollAnswersForm.Choice)]
    [TestCase(false, null, true, PollAnswersForm.Cloud, PollAnswersForm.Cloud)]
    [TestCase(false, null, true, PollAnswersForm.Text, PollAnswersForm.Text)]
    [TestCase(false, null, true, PollAnswersForm.Choice, PollAnswersForm.Text)]
    public void FormOf_WhenAskedForARound_ShouldFollowTheRule(bool open, PollAnswersForm? stored, bool typed, PollAnswersForm slideNow, PollAnswersForm expected)
    {
        var form = PollForms.FormOf(open, stored, typed, slideNow);

        form.ShouldBe(expected);
    }

    [Test]
    public async Task FormOf_WhenThePollsFormChangedSince_ShouldGiveTheRoundsOwn()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, Taking(PollAnswersForm.Text));
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(typed.Id, "guest-1", "Ship it");
        await Rows.CloseAsync(typed.Id, joinedAtClose: 1);
        await Rows.SettingsAsync(poll.SlideId, Taking(PollAnswersForm.Choice));
        var picked = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.AnswerAsync(picked.Id, "guest-1", 0);
        await Rows.CloseAsync(picked.Id, joinedAtClose: 1);
        await Rows.SettingsAsync(poll.SlideId, Taking(PollAnswersForm.Cloud));
        var open = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 3);

        var forms = await ReadAsync(poll.SessionId);

        forms.Count.ShouldBe(3);
        forms[typed.Id].ShouldBe(PollAnswersForm.Text);
        forms[picked.Id].ShouldBe(PollAnswersForm.Choice);
        forms[open.Id].ShouldBe(PollAnswersForm.Cloud);
    }

    // K3's fallbacks, for rounds that closed before they kept their form.
    [TestCase(PollAnswersForm.Choice, PollAnswersForm.Text)]
    [TestCase(PollAnswersForm.Text, PollAnswersForm.Text)]
    [TestCase(PollAnswersForm.Cloud, PollAnswersForm.Cloud)]
    public async Task FormOf_WhenTheRoundKeptNoForm_ShouldGoByItsAnswers(PollAnswersForm slideNow, PollAnswersForm typedReads)
    {
        var poll = await SeedPollAsync();
        var picked = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(picked.Id, "guest-1", 0);
        await Rows.CloseAsync(picked.Id, joinedAtClose: 1, asBefore: true);
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.TextAsync(typed.Id, "guest-1", "Ship it");
        await Rows.CloseAsync(typed.Id, joinedAtClose: 1, asBefore: true);
        await Rows.SettingsAsync(poll.SlideId, Taking(slideNow));

        var forms = await ReadAsync(poll.SessionId);

        forms[picked.Id].ShouldBe(PollAnswersForm.Choice);
        forms[typed.Id].ShouldBe(typedReads);
    }

    [Test]
    public async Task FormOf_WhenTheTalkHasQuickPollsAndOtherRounds_ShouldReadOnlyOpenedSlideAndQuickRounds()
    {
        var poll = await SeedPollAsync();
        var seed = new QuickPollSeed(Factory.Services);
        var quick = await seed.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide, QuickPreset.YesNo);
        var closed = await seed.RoundAsync(quick.Id);
        await seed.CloseAsync(closed.Id);
        var open = await seed.RoundAsync(quick.Id);
        var draft = await Rows.RoundAsync(poll.SlideId, poll.SessionId, PollPhase.Draft);
        // Going live opened the talk's Q&A round.
        var qa = await QaRoundIdAsync(poll.SessionId);

        var forms = await ReadAsync(poll.SessionId);

        forms.Keys.ShouldBe([closed.Id, open.Id], ignoreOrder: true);
        forms.Values.ShouldAllBe(form => form == PollAnswersForm.Choice);
        forms.Keys.ShouldNotContain(draft.Id);
        forms.Keys.ShouldNotContain(qa);
    }

    private async Task<Guid> QaRoundIdAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.Where(r => r.SessionId == sessionId && r.Kind == PollKind.Qa).Select(r => r.Id).SingleAsync();
    }

    private async Task<IReadOnlyDictionary<Guid, PollAnswersForm>> ReadAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<PollForms>().ReadAsync(sessionId, CancellationToken.None);
    }
}

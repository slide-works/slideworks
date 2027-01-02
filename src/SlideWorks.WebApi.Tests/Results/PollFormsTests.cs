using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The form a poll round's answers took (SW-12 K3): PollForms' rule for one round, and its read of a talk's rounds from
// rows seeded as the app stores them, and as it stored them before rounds kept their form.
[TestFixture]
public class PollFormsTests : PollTestFixture
{
    private readonly SqlCommandCounter _commands = new();

    // No deadline source, so the app's background work runs no query of its own among those counted.
    protected override void ConfigurePollServices(IServiceCollection services)
    {
        services.RemoveAll<IRoundDeadlineSource>();
        _commands.AddTo(services);
    }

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

    [TestCase("scales")]
    [TestCase("guess")]
    public async Task FormOf_WhenTheSlideIsAQuestion_ShouldReadItsRoundsAsChoices(string layout)
    {
        var poll = await SeedPollAsync();
        await Rows.LayoutAsync(poll.SlideId, layout, layout == "guess" ? QuestionSeed.GUESS : QuestionSeed.SCALES);
        var closed = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.ValuesAsync(closed.Id, "guest-1", layout == "guess" ? [42] : [4, 5]);
        await Rows.CloseAsync(closed.Id, joinedAtClose: 1);
        var open = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);

        var forms = await ReadAsync(poll.SessionId);

        forms.Keys.ShouldBe([closed.Id, open.Id], ignoreOrder: true);
        forms.Values.ShouldAllBe(form => form == PollAnswersForm.Choice);
    }

    [TestCase(1)]
    [TestCase(8)]
    public async Task ReadAsync_WhenTheTalkHasMoreRounds_ShouldStillRunOneQuery(int rounds)
    {
        var poll = await SeedPollAsync();
        for (var number = 1; number <= rounds; number++)
        {
            var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: number);
            await Rows.TextAsync(round.Id, "guest-1", "Ship it");
            await Rows.CloseAsync(round.Id, joinedAtClose: 1, asBefore: number % 2 == 0);
        }
        _commands.Reset();

        var forms = await ReadAsync(poll.SessionId);

        forms.Count.ShouldBe(rounds);
        _commands.Count.ShouldBe(1, string.Join("\n--\n", _commands.Texts));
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

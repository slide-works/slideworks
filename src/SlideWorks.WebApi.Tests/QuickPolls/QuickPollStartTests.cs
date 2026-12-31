using System.Collections.Concurrent;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What Start refuses (SW-619 C2) and its races (C5): the body, the session, the presenter's slide, a slide with a question
// of its own, and a start while the presenter moves or another start is under way.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollStartTests : QuickPollActionFixture
{
    private static readonly string _long = new('x', 121);
    private static readonly string _longOption = new('x', 61);

    private static readonly object[] _wrongBodies =
    [
        new object[] { new { slide = SLIDE, preset = "yesNo", question = _long }, "question: at most 120 characters" },
        new object[] { new { slide = SLIDE, preset = "yesNo", options = new[] { "a", "b", "c", "d" } }, "options: only on A / B / C / D" },
        new object[] { new { slide = SLIDE, preset = "abcd", options = new[] { "a", "b" } }, "options: exactly 4 texts" },
        new object[] { new { slide = SLIDE, preset = "abcd", options = new[] { "a", _longOption, "c", "d" } }, "options[1]: at most 60 characters" },
        new object[] { new { slide = SLIDE, preset = "yesNo", question = "Tabs\tor spaces?" }, "question: no line breaks or control characters" },
        new object[] { new { slide = SLIDE, preset = "abcd", options = new[] { "a", "b", "two\nlines", "d" } }, "options[2]: no line breaks or control characters" },
        new object[] { new { slide = SLIDE, preset = "abcd", options = new[] { "Tabs", " tabs ", "", "" } }, "options: each answer must be different" },
        new object[] { new { slide = SLIDE, preset = "yesNo", lowest = 1 }, "lowest: only on Number" },
        new object[] { new { slide = SLIDE, preset = "yesNo", highest = 1 }, "highest: only on Number" },
        new object[] { new { slide = SLIDE, preset = "number", lowest = -1 }, "lowest: must be 0 to 999,999,999" },
        new object[] { new { slide = SLIDE, preset = "number", lowest = 5_000_000_000L }, "lowest: must be 0 to 999,999,999" },
        new object[] { new { slide = SLIDE, preset = "number", lowest = 100 }, "highest: must be above lowest and at most 1,000,000,000" },
        new object[] { new { slide = SLIDE, preset = "number", highest = 1_000_000_001 }, "highest: must be above lowest and at most 1,000,000,000" },
    ];

    // A gate holds one call, once, so each test has its own.
    private Gate _quickLock = new();
    private Gate _underLock = new();
    private readonly CallCounter _asked = new();
    private readonly ConcurrentDictionary<string, int> _rowsAtRelease = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.Decorate<ILiveLocks>((provider, inner) => new GatedLocks(inner, () => _quickLock, () => _underLock, _asked, name => CountAtReleaseAsync(provider, name)));
    }

    [SetUp]
    public void NewGates() => (_quickLock, _underLock) = (new Gate(), new Gate());

    [TearDown]
    public void LetGo()
    {
        _quickLock.Release();
        _underLock.Release();
    }

    [TestCaseSource(nameof(_wrongBodies))]
    public async Task Start_WhenTheBodyIsWrong_ShouldSayWhy(object body, string error)
    {
        var deck = await LiveDeckAsync();
        var before = await SnapshotAsync(deck.DeckId);

        (await RefusalAsync(await StartAsync(deck.DeckId, body))).ShouldBe((HttpStatusCode.BadRequest, error));

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [Test]
    public async Task Start_WhenTheBodyIsWrongAndTheDeckIsNotLive_ShouldSayTheBodyFirst()
    {
        var deck = await LiveDeckAsync();
        (await Client.DeleteAsync($"/api/decks/{deck.DeckId}/live")).EnsureSuccessStatusCode();

        (await RefusalAsync(await StartAsync(deck.DeckId, new { slide = 9, preset = "yesNo", question = _long }))).ShouldBe((HttpStatusCode.BadRequest, "question: at most 120 characters"));
        (await RefusalAsync(await StartAsync(deck.DeckId, new { slide = 9, preset = "yesNo" }))).ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.NOT_LIVE));
    }

    // B is the letter A typed, and A was left empty.
    [Test]
    public async Task Start_WhenATypedAnswerIsAnotherAnswersLetter_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();

        var refusal = await RefusalAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset = "abcd", options = new[] { "", "a", "", "" } }));

        refusal.ShouldBe((HttpStatusCode.BadRequest, "options: each answer must be different"));
    }

    [Test]
    public async Task Start_WhenTheSlideMovedMeanwhile_ShouldBeRefusedAndWriteNothing()
    {
        var deck = await LiveDeckAsync();
        var before = await SnapshotAsync(deck.DeckId);
        _quickLock.Arm(LiveKeys.QuickPollLock(deck.DeckId));

        // The presenter moves while the start waits its turn, so it reads the position only once it holds the lock.
        var start = StartAsync(deck.DeckId);
        await _quickLock.EnteredAsync();
        Presentations.Set(SettablePresentations.At(deck.DeckId, deck.Slide));
        _quickLock.Release();

        (await RefusalAsync(await start)).ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.SLIDE_MOVED));
        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [TestCase("poll")]
    [TestCase("scales")]
    [TestCase("ranking")]
    [TestCase("points")]
    [TestCase("grid")]
    [TestCase("pin")]
    [TestCase("guess")]
    [TestCase("quiz")]
    [TestCase("word-cloud")]
    [TestCase("open-text")]
    public async Task Start_WhenTheSlideHasItsOwnQuestion_ShouldBeRefused(string layout)
    {
        var deck = await LiveDeckAsync();
        // The poll slide, so the layout is all that differs from the slide a start is allowed on.
        Presentations.Set(SettablePresentations.At(deck.DeckId, deck.Slide));
        if (layout != "poll")
        {
            await Rows.LayoutAsync(deck.SlideId, layout, "{}");
        }
        var before = await SnapshotAsync(deck.DeckId);

        (await RefusalAsync(await StartAsync(deck.DeckId, new { slide = deck.Slide, preset = "yesNo" }))).ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.SLIDE_HAS_QUESTION));

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [Test]
    public async Task Start_WhenTheSlideIsQAndA_ShouldOpen()
    {
        var deck = await LiveDeckAsync();
        await Rows.LayoutAsync(deck.SlideId, "qa", "{}");
        Presentations.Set(SettablePresentations.At(deck.DeckId, deck.Slide));

        var view = await ViewAsync(await StartAsync(deck.DeckId, new { slide = deck.Slide, preset = "yesNo" }));

        view.GetProperty("phase").GetString().ShouldBe("open");
        view.GetProperty("slide").GetInt32().ShouldBe(deck.Slide);
    }

    [Test]
    public async Task Start_WhenTwoAreAtOnce_ShouldOpenOneAndRefuseTheOther()
    {
        var deck = await LiveDeckAsync();

        var name = LiveKeys.QuickPollLock(deck.DeckId);
        _underLock.Arm(name);

        var first = StartAsync(deck.DeckId);
        await _underLock.EnteredAsync();
        var second = StartAsync(deck.DeckId);
        await _asked.WhenCalledAsync(name, 2);
        second.IsCompleted.ShouldBeFalse();
        _underLock.Release();

        await ViewAsync(await first);
        (await RefusalAsync(await second)).ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.QUICK_POLL_OPEN));
        (await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem();
    }

    // The arrival rule waits for the lock a start holds, and must then find the poll it has to close.
    [Test]
    public async Task Start_WhenItLetsGoOfTheQuickPollLock_ShouldHaveCommittedThePoll()
    {
        var deck = await LiveDeckAsync();

        await ViewAsync(await StartAsync(deck.DeckId));

        _rowsAtRelease[LiveKeys.QuickPollLock(deck.DeckId)].ShouldBe(1);
    }

    // How many quick polls another connection can see when the lock of a deck is about to be let go.
    private async Task CountAtReleaseAsync(IServiceProvider provider, string name)
    {
        const string PREFIX = "quick-poll:";
        if (!name.StartsWith(PREFIX, StringComparison.Ordinal))
        {
            return;
        }
        var deckId = name[PREFIX.Length..];
        await using var scope = provider.CreateAsyncScope();
        _rowsAtRelease[name] = await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuickPolls.CountAsync(q => q.DeckId == deckId);
    }

    // Holds the next caller of an armed lock, before it asks for it or once it has it, counts who asks, and runs a check
    // before a lock is let go.
    private sealed class GatedLocks(ILiveLocks inner, Func<Gate> before, Func<Gate> under, CallCounter asked, Func<string, Task> releasing) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            await before().PassAsync(name);
            asked.Record(name);
            var held = await inner.AcquireAsync(name, ct);
            await under().PassAsync(name);
            return new Lease(held, () => releasing(name));
        }

        private sealed class Lease(IAsyncDisposable held, Func<Task> releasing) : IAsyncDisposable
        {
            public async ValueTask DisposeAsync()
            {
                await releasing();
                await held.DisposeAsync();
            }
        }
    }
}

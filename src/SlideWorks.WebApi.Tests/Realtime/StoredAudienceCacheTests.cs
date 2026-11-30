using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The audience cache's fencing (C5, C9 amendment D26) on the in-memory store, with a hook standing in for the other holder who
// writes while a stale holder is paused between its read and its write.
[TestFixture]
public class StoredAudienceCacheTests
{
    private const string DECK = "deck-1";
    private static readonly TranslationSettings _off = new(false, "en", []);
    private static readonly TranslationSettings _ja = new(true, "en", ["ja"]);
    private static readonly TranslationSettings _jaFr = new(true, "en", ["ja", "fr"]);

    private InMemoryLiveStore _store = null!;
    private ILiveStore _hooked = null!;
    private HookedLiveStore _hooks = null!;
    private StoredAudienceCache _cache = null!;
    private StoredAudienceCache _other = null!;

    [SetUp]
    public void SetUp()
    {
        _store = new InMemoryLiveStore(TimeProvider.System);
        (_hooked, _hooks) = HookedLiveStore.Wrap(_store);
        _cache = new StoredAudienceCache(_hooked);
        _other = new StoredAudienceCache(_store);
    }

    [Test]
    public async Task Store_WhenAnotherHolderWroteSinceTheFence_ShouldThrowLiveUnavailableAndWriteNothing()
    {
        var fence = await _cache.FenceAsync(DECK, ["en"]);
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 2))]);

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.StoreAsync(DECK, fence, _off, [("en", State(seq: 1))]));

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(2);
    }

    [Test]
    public async Task Invalidate_WhenAnotherHolderWritesAfterTheRead_ShouldBeRefusedAndLeaveTheNewerStateAlone()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 1))]);
        var raced = false;
        _hooks.After = (method, args) =>
        {
            if (method == nameof(ILiveStore.GetAsync) && !raced)
            {
                raced = true;
                // The in-memory store answers synchronously, so both calls have finished when the hook returns.
                _ = RewriteAsync(5);
            }
        };

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.InvalidateAsync(DECK));

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(5);
    }

    [Test]
    public async Task Invalidate_ShouldMissEveryLanguageWithoutDeletingPayloads()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en", "ja"]), _ja, [("en", State(seq: 1)), ("ja", State(seq: 1))]);
        var deletes = 0;
        _hooks.Before = (method, _) => deletes += method == nameof(ILiveStore.DeleteAsync) ? 1 : 0;

        await _cache.InvalidateAsync(DECK);

        deletes.ShouldBe(0);
        (await _other.GetAsync(DECK, "en")).ShouldBeNull();
        (await _other.GetAsync(DECK, "ja")).ShouldBeNull();
    }

    [Test]
    public async Task Store_WhenALapsedHolderWritesAPayloadAfterTheNewHoldersIndexCommitted_ShouldBeRefusedAndKeepTheNewerState()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 1))]);
        // The stale holder read its fence here, then its lease lapsed.
        var stale = await _cache.FenceAsync(DECK, ["en"]);
        // The new holder commits its payload and index, which moves the payload's version.
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 7))]);

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.StoreAsync(DECK, stale, _off, [("en", State(seq: 3))]));

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(7);
    }

    [Test]
    public async Task Store_WhenTheIndexWriteIsRefused_ShouldLeaveThePayloadsAMiss()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 1))]);
        var stale = await _cache.FenceAsync(DECK, ["en"]);
        // Only the index moves: another holder tombstones it.
        await _other.InvalidateAsync(DECK);

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.StoreAsync(DECK, stale, _ja, [("en", State(seq: 2))]));

        (await _other.GetAsync(DECK, "en")).ShouldBeNull();
    }

    // The lapsed holder fenced (a tombstone of its own), then its lease lapsed; the new holder invalidates, stores and commits.
    // The lapsed holder reads the payload versions afterwards, so they are the new holder's, and without the index read after
    // them it would write its payload on top of the new holder's and only then be refused at the index.
    [Test]
    public async Task Watch_WhenTheNewHolderCommittedSinceTheFence_ShouldBeRefusedAndLeaveTheNewHoldersCacheUsable()
    {
        var lapsed = await _cache.InvalidateAsync(DECK);
        await RewriteAsync(7);

        await Should.ThrowAsync<LiveUnavailableException>(async () =>
        {
            var watched = await _cache.WatchAsync(lapsed, DECK, ["en"]);
            await _cache.StoreAsync(DECK, watched, _off, [("en", State(seq: 3))]);
        });

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(7);
    }

    [Test]
    public async Task Store_WhenTheSettingsAreUnchanged_ShouldNotShowItsPayloadBeforeTheIndexCommits()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _off, [("en", State(seq: 1))]);
        var fence = await _cache.FenceAsync(DECK, ["en"]);
        Task<AudienceState?>? seenBeforeCommit = null;
        _hooks.Before = (method, args) =>
        {
            if (method == nameof(ILiveStore.CompareAndSetAsync) && args[0] is string key && key.EndsWith(":langs", StringComparison.Ordinal))
            {
                // The payload is written, the index is not: a reader must not take the payload for the committed one's.
                // The in-memory store answers synchronously, so the read is done when the hook returns.
                seenBeforeCommit = _other.GetAsync(DECK, "en");
            }
        };

        await _cache.StoreAsync(DECK, fence, _off, [("en", State(seq: 2))]);

        (await seenBeforeCommit!).ShouldBeNull();
        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(2);
    }

    [Test]
    public async Task Store_WhenAnotherLanguageIsCachedUnderTheSameSettings_ShouldKeepItCached()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en", "ja"]), _ja, [("en", State(seq: 1)), ("ja", State(seq: 1))]);

        // A join in one language stores only that language, and must not drop the other's.
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["ja"]), _ja, [("ja", State(seq: 2))]);

        (await _other.GetAsync(DECK, "ja"))!.Seq.ShouldBe(2);
        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(1);
    }

    [Test]
    public async Task Store_WhenTheSettingsChanged_ShouldDropTheOtherLanguages()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en", "ja"]), _ja, [("en", State(seq: 1)), ("ja", State(seq: 1))]);

        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _jaFr, [("en", State(seq: 2))]);

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(2);
        (await _other.GetAsync(DECK, "ja")).ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenALanguageIsNotInTheIndex_ShouldMiss()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK, ["en"]), _ja, [("en", State(seq: 1))]);

        (await _other.GetAsync(DECK, "ja")).ShouldBeNull();
        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(1);
    }

    private async Task RewriteAsync(long seq)
    {
        await _other.StoreAsync(DECK, await _other.WatchAsync(await _other.InvalidateAsync(DECK), DECK, ["en"]), _off, [("en", State(seq))]);
    }

    private static AudienceState State(long seq) => new(DECK, seq, AudiencePhase.Live, null, 0, null, null, null);
}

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
        var fence = await _cache.FenceAsync(DECK);
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _off, [("en", State(seq: 2))]);

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.StoreAsync(DECK, fence, _off, [("en", State(seq: 1))]));

        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(2);
    }

    [Test]
    public async Task Invalidate_WhenAnotherHolderWritesAfterTheRead_ShouldBeRefusedAndLeaveTheNewerStateAlone()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _off, [("en", State(seq: 1))]);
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
    public async Task Invalidate_WhenRemovingPayloadsFailsMidway_ShouldLeaveNoIndexEntryForThem()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _ja, [("en", State(seq: 1)), ("ja", State(seq: 1))]);
        _hooks.Before = (method, _) =>
        {
            if (method == nameof(ILiveStore.DeleteAsync))
            {
                throw new LiveUnavailableException("down", null);
            }
        };

        await Should.ThrowAsync<LiveUnavailableException>(() => _cache.InvalidateAsync(DECK));

        // The payloads are still in the store, but the index no longer lists them.
        (await _other.GetAsync(DECK, "en")).ShouldBeNull();
        (await _other.GetAsync(DECK, "ja")).ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenAPayloadBelongsToAnEarlierIndex_ShouldMiss()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _off, [("en", State(seq: 1))]);
        // The settings move: a new index lists en again, but writing its payload fails, so the old payload is still there.
        _hooks.Before = (method, args) =>
        {
            if (method == nameof(ILiveStore.SetAsync))
            {
                throw new LiveUnavailableException("down", null);
            }
        };
        await Should.ThrowAsync<LiveUnavailableException>(async () =>
            await _cache.StoreAsync(DECK, await _cache.FenceAsync(DECK), _ja, [("en", State(seq: 2))]));

        (await _other.GetAsync(DECK, "en")).ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenALanguageIsNotInTheIndex_ShouldMiss()
    {
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _ja, [("en", State(seq: 1))]);

        (await _other.GetAsync(DECK, "ja")).ShouldBeNull();
        (await _other.GetAsync(DECK, "en"))!.Seq.ShouldBe(1);
    }

    private async Task RewriteAsync(long seq)
    {
        await _other.InvalidateAsync(DECK);
        await _other.StoreAsync(DECK, await _other.FenceAsync(DECK), _off, [("en", State(seq))]);
    }

    private static AudienceState State(long seq) => new(DECK, seq, AudiencePhase.Live, null, 0, null, null, null);
}

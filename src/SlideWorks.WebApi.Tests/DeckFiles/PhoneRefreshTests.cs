using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A write whose refresh of the phones fails is committed all the same: PhoneRefreshes tells them again by itself.
[TestFixture]
[CancelAfter(120000)]
public class PhoneRefreshTests : HandOutFixture
{
    [Test]
    public async Task Refresh_WhenTheFirstFails_ShouldReachThePhonesWithNoSecondPress()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        Faults.Fail(deck);

        var status = await StatusOfPressAsync(deck, file);
        Clock.Advance(PhoneRefreshes.Retries[0]);
        var pushed = await NextStateAsync(guest);

        status.ShouldBe(204);
        FileIds(joined).ShouldBeEmpty();
        FileIds(pushed).ShouldBe([file]);
        (await JoinedFilesAsync(code)).ShouldBe([file]);
        LogLinesOf(deck).ShouldHaveSingleItem().ShouldEndWith(
            $"Could not tell the phones about the files of deck {deck}: LiveUnavailableException");
    }

    [Test]
    public async Task Refresh_WhenItFailsAfterARemoval_ShouldTakeTheNameFromThePhones()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenFileAsync(deck);
        // Seeded rows tell no phone, and Go live has already cached a state.
        await Factory.Services.GetRequiredService<IAudienceRelay>().RefreshAsync(deck);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        Faults.Fail(deck);

        using var removed = await Client.DeleteAsync(DeckFileRoutes.Url(deck, $"/{file}"));
        Clock.Advance(PhoneRefreshes.Retries[0]);
        var pushed = await NextStateAsync(guest);

        removed.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        FileIds(joined).ShouldBe([file]);
        FileIds(pushed).ShouldBeEmpty();
        (await JoinedFilesAsync(code)).ShouldBeEmpty();
    }

    // Two presses fail, and then every retry: one run of retries and one error, not two.
    [Test]
    public async Task Refresh_WhenEveryTryFails_ShouldGiveUpWithOneError()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        Faults.Fail(deck, int.MaxValue);
        var gaveUp = RefreshLog.WhenLogged(line => line.Contains($"files of deck {deck} after", StringComparison.Ordinal));
        var before = Faults.Asked.CallsFor(deck);

        var statuses = new[] { await StatusOfPressAsync(deck, file), await StatusOfPressAsync(deck, file) };
        for (var retry = 0; retry < PhoneRefreshes.Retries.Count; retry++)
        {
            Clock.Advance(PhoneRefreshes.Retries[retry]);
            await Faults.Asked.WhenCalledAsync(deck, before + statuses.Length + retry + 1);
        }
        await Bounded.AwaitAsync(gaveUp, "the error");
        Clock.Advance(TimeSpan.FromMinutes(1));

        statuses.ShouldBe([204, 204]);
        (Faults.Asked.CallsFor(deck) - before).ShouldBe(statuses.Length + PhoneRefreshes.Retries.Count);
        LogLinesOf(deck).Where(line => line.Contains("Gave up", StringComparison.Ordinal)).ShouldHaveSingleItem()
            .ShouldEndWith($"Gave up telling the phones about the files of deck {deck} after {PhoneRefreshes.Retries.Count} retries");
    }

    // On an instance of its own: the host's is shared with the fixture's other tests.
    [Test]
    public async Task Stop_WhenARetryWaits_ShouldGiveItUpAndDoNothingTheSecondTime()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var refreshes = new PhoneRefreshes(
            Factory.Services.GetRequiredService<IAudienceRelay>(), Clock, NullLogger<PhoneRefreshes>.Instance);
        Faults.Fail(deck);
        var before = Faults.Asked.CallsFor(deck);
        await refreshes.RefreshAsync(deck);

        await Bounded.AwaitAsync(refreshes.StopAsync(CancellationToken.None), "the stop");
        refreshes.Dispose();
        await Bounded.AwaitAsync(refreshes.StopAsync(CancellationToken.None), "the second stop");
        Clock.Advance(PhoneRefreshes.Retries[0]);

        (Faults.Asked.CallsFor(deck) - before).ShouldBe(1);
    }

    // The fixture's tests share one log, so a test reads its own deck's lines.
    private IReadOnlyList<string> LogLinesOf(string deck)
        => [.. RefreshLog.Lines.Where(line => line.Contains(deck, StringComparison.Ordinal))];

    // The files of a phone that joins now.
    private async Task<IReadOnlyList<string>> JoinedFilesAsync(string code)
    {
        await using var late = await GuestClient.ConnectAsync(Factory);
        return FileIds(await late.Connection.InvokeAsync<JsonElement>("JoinAudience", code));
    }

    private static async Task<JsonElement> NextStateAsync(GuestClient guest)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == "audienceState")
            {
                return frame;
            }
        }
    }
}

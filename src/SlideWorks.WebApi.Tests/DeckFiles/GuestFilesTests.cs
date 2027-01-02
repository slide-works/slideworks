using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Serilog.Core;
using Serilog.Events;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Join;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A guest's files during the talk (SW-569 C11): who gets one, by the routes and by a link.
[TestFixture]
public class GuestFilesTests : GuestFilesFixture
{
    private readonly RecordingJoinLookupLimiter _limiter = new();
    private readonly FailingJoins _joins = new();
    private readonly LogLines _log = new();

    protected override Dictionary<string, string?> ExtraConfig => new() { ["Serilog:MinimumLevel:Override:Microsoft.AspNetCore"] = "Information" };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton<IJoinLookupLimiter>(_limiter)
        .AddSingleton<ILogEventSink>(_log)
        .ConfigureAppDbContext(options => options.AddInterceptors(_joins));

    [TearDown]
    public void Reset()
    {
        _limiter.Refuse = false;
        _joins.Fail = false;
    }

    [Test]
    public async Task Files_WhenTheGuestNeverJoined_ShouldBeEmpty()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var seated = NewPhone();
        await JoinAsync(seated, code);
        using var stranger = NewPhone();
        await stranger.OpenAsync(code);
        using var bare = NewPhone();

        (await seated.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
        (await stranger.ListAsync(code)).ShouldBe(([], null), new ListComparer());
        (await bare.ListAsync(code)).Names.ShouldBeEmpty();
        await GoneAsync(stranger.ContentAsync(code, file));
        await GoneAsync(stranger.LinkAsync(code, file));
        await GoneAsync(bare.ContentAsync(code, file));
        await GoneAsync(bare.LinkAsync(code, file));
    }

    [Test]
    public async Task Files_WhenTheFileWasNeverHandedOut_ShouldBe404()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck, "free.txt");
        var held = (await DeckFileSeed.AddAsync(Factory, deck, "answers.pdf", slides: [1], toAudience: true)).Id;
        var presenters = (await DeckFileSeed.AddAsync(Factory, deck, "script.txt")).Id;
        var removed = (await DeckFileSeed.AddAsync(Factory, deck, "old.txt", toAudience: true, removed: true)).Id;
        using var phone = NewPhone();
        await JoinAsync(phone, code);

        (await phone.ListAsync(code)).Names.ShouldBe(["free.txt"]);
        foreach (var file in new[] { held, presenters, removed, "df_none" })
        {
            await GoneAsync(phone.ContentAsync(code, file));
            await GoneAsync(phone.LinkAsync(code, file));
        }

        await DeckFileSeed.HandOutAsync(Factory, deck, held);
        (await phone.TextAsync($"/api/join/{code}/files/{held}/content")).ShouldBe("answers.pdf");
    }

    [Test]
    public async Task Files_WhenTheFileIsAnotherDecks_ShouldBe404()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        var (other, otherCode) = await GoLiveAsync();
        var theirs = await GivenFileAsync(other, "theirs.txt");
        using var phone = NewPhone();
        await JoinAsync(phone, code);

        await GoneAsync(phone.ContentAsync(code, theirs));
        await GoneAsync(phone.ContentAsync(otherCode, theirs));
        (await phone.ListAsync(otherCode)).Names.ShouldBeEmpty();
    }

    [Test]
    public async Task Content_ShouldBeADownloadThatIsNeverCachedOrRun()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck, "page.html", "<script>alert(1)</script>");
        using var phone = NewPhone();
        await JoinAsync(phone, code);

        using var response = await phone.ContentAsync(code, file);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/octet-stream");
        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        response.Headers.GetValues("X-Content-Type-Options").ShouldBe(["nosniff"]);
        response.Headers.GetValues("Content-Security-Policy").ShouldBe(["default-src 'none'; sandbox"]);
        response.Headers.CacheControl!.ToString().ShouldBe("no-store, private");
        (await response.Content.ReadAsStringAsync()).ShouldBe("<script>alert(1)</script>");
    }

    [Test]
    public async Task Files_WhenANewSessionOpens_ShouldBeNothingUntilTheGuestJoinsIt()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);
        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);

        await StartAsync(deck);

        (await phone.ListAsync(code)).ShouldBe(([], null), new ListComparer());
        await GoneAsync(phone.ContentAsync(code, file));
        await JoinAsync(phone, code);
        (await phone.ListAsync(code)).ShouldBe((["handout.pdf"], null), new ListComparer());
    }

    [Test]
    public async Task Link_WhenTheGuestIsInALaterSession_ShouldNotFollow()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var link = await phone.LinkUrlAsync(code, file);
        using var browser = NewPhone();
        (await browser.TextAsync(link)).ShouldBe("0123456789");

        await EndAsync(deck);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await StartAsync(deck);
        await GoneAsync(browser.GetAsync(link));
        await JoinAsync(phone, code);

        await GoneAsync(browser.GetAsync(link));
        (await browser.TextAsync(await phone.LinkUrlAsync(code, file))).ShouldBe("0123456789");
    }

    [Test]
    public async Task Link_WhenOpenedInAnotherBrowser_ShouldDownload()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);

        var link = await phone.LinkUrlAsync(code, file);

        link.ShouldMatch("^/api/join/downloads/[A-Za-z0-9_-]{43}$");
        using var browser = NewPhone();
        (await browser.TextAsync(link)).ShouldBe("0123456789");
        Clock.Advance(TimeSpan.FromMinutes(10) - TimeSpan.FromSeconds(1));
        (await browser.TextAsync("/th" + link)).ShouldBe("0123456789");
        Clock.Advance(TimeSpan.FromSeconds(1));
        await GoneAsync(browser.GetAsync(link));
        await GoneAsync(browser.GetAsync("/api/join/downloads/none"));
    }

    [Test]
    public async Task Link_WhenTheFileIsWithdrawnAfterwards_ShouldBeRefused()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var link = await phone.LinkUrlAsync(code, file);
        (await phone.TextAsync(link)).ShouldBe("0123456789");

        using var removed = await Client.DeleteAsync(DeckFileRoutes.Url(deck, $"/{file}"));
        removed.IsSuccessStatusCode.ShouldBeTrue();

        await GoneAsync(phone.GetAsync(link));
        await GoneAsync(phone.ContentAsync(code, file));
        (await phone.ListAsync(code)).Names.ShouldBeEmpty();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Content_WhenANewVersionArrivesMidway_ShouldStartAgain(bool byLink)
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var path = byLink ? await phone.LinkUrlAsync(code, file) : $"/api/join/{code}/files/{file}/content";
        var (first, tag) = await RangeAsync(phone, path, 0, null);
        var (rest, _) = await RangeAsync(phone, path, 4, tag);
        (first, rest).ShouldBe((HttpStatusCode.PartialContent + " 0123456789", HttpStatusCode.PartialContent + " 456789"));
        tag!.IsWeak.ShouldBeFalse();

        await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file}/versions"), new StringContent("abcdefghij")).OkAsync();

        var (again, next) = await RangeAsync(phone, path, 4, tag);
        again.ShouldBe(HttpStatusCode.OK + " abcdefghij");
        next.ShouldNotBe(tag);
    }

    [Test]
    public async Task Files_WhenTheSeatsRowCouldNotBeSaved_ShouldStillDownloadDuringTheTalkAndAfter()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        await EndAsync(deck);
        Clock.Advance(TimeSpan.FromHours(3));
        using var phone = NewPhone();
        await phone.OpenAsync(code);
        await using var waiting = await GuestClient.ConnectAsync(Factory, guestId: phone.GuestId);
        await waiting.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        _joins.Fail = true;
        await StartAsync(deck);
        _joins.Fail = false;

        _joins.Failed.ShouldBeGreaterThan(0);
        (await RowsAsync(phone.GuestId)).ShouldBe(0);
        (await phone.TextAsync($"/api/join/{code}/files/{file}/content")).ShouldBe("0123456789");
        (await RowsAsync(phone.GuestId)).ShouldBe(1);
        await EndAsync(deck);
        (await phone.TextAsync($"/api/join/{code}/files/{file}/content")).ShouldBe("0123456789");
    }

    [Test]
    public async Task Lookup_WhenTheCodeIsUnknown_ShouldCountAMissAndBeLimited()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        var unknown = code == "000000" ? "000001" : "000000";
        var before = _limiter.Misses;

        foreach (var call in new[] { phone.GetAsync($"/api/join/{unknown}/files"), phone.ContentAsync(unknown, "df_none"), phone.LinkAsync(unknown, "df_none") })
        {
            (await call.OkAsync(HttpStatusCode.NotFound)).Text("error").ShouldBe("no_session");
        }

        (_limiter.Misses - before).ShouldBe(3);
        _limiter.Refuse = true;
        (await phone.GetAsync($"/api/join/{code}/files").OkAsync(HttpStatusCode.TooManyRequests)).Text("error").ShouldBe("too_many_attempts");
        phone.Set.ShouldBeEmpty();
    }

    [Test]
    public async Task Link_WhenItsRequestIsLogged_ShouldNotShowTheToken()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var link = await phone.LinkUrlAsync(code, file);
        var token = link[(link.LastIndexOf('/') + 1)..];
        var earlier = _log.Lines.Count;

        (await phone.TextAsync(link)).ShouldBe("0123456789");
        (await phone.TextAsync("/th" + link)).ShouldBe("0123456789");

        var lines = _log.Lines.Skip(earlier).ToList();
        lines.ShouldContain(line => line.Contains("RequestPath=\"/api/join/downloads/{token}\""));
        lines.ShouldContain(line => line.Contains("RequestPath=\"/th/api/join/downloads/{token}\""));
        lines.Where(line => line.Contains(token)).ShouldBeEmpty();
    }

    private static async Task<(string Answer, EntityTagHeaderValue? Tag)> RangeAsync(GuestPhone phone, string path, int from, EntityTagHeaderValue? ifRange)
    {
        using var response = await phone.SendAsync(HttpMethod.Get, path, request =>
        {
            request.Headers.Range = new RangeHeaderValue(from, null);
            request.Headers.IfRange = ifRange is null ? null : new RangeConditionHeaderValue(ifRange);
        });
        return ($"{response.StatusCode} {await response.Content.ReadAsStringAsync()}", response.Headers.ETag);
    }

    private async Task<int> RowsAsync(string guestId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceJoins.CountAsync(j => j.GuestId == guestId);
    }

    private sealed class ListComparer : IEqualityComparer<(IReadOnlyList<string> Names, string? Until)>
    {
        public bool Equals((IReadOnlyList<string> Names, string? Until) x, (IReadOnlyList<string> Names, string? Until) y)
            => x.Until == y.Until && x.Names.SequenceEqual(y.Names);

        public int GetHashCode((IReadOnlyList<string> Names, string? Until) value) => value.Names.Count;
    }

    // Refuses every save that would add a seat's row, while Fail is set.
    private sealed class FailingJoins : SaveChangesInterceptor
    {
        private int _failed;

        public bool Fail { get; set; }

        public int Failed => Volatile.Read(ref _failed);

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Fail && eventData.Context!.ChangeTracker.Entries<AudienceJoin>().Any())
            {
                Interlocked.Increment(ref _failed);
                throw new DbUpdateException("The seat's row was refused.");
            }
            return ValueTask.FromResult(result);
        }
    }

    // Every event the app logs, its message and all its properties in one line.
    private sealed class LogLines : ILogEventSink
    {
        private readonly ConcurrentQueue<string> _lines = new();

        public IReadOnlyCollection<string> Lines => _lines;

        public void Emit(LogEvent logEvent)
            => _lines.Enqueue($"{logEvent.RenderMessage()} {string.Join(' ', logEvent.Properties.Select(p => $"{p.Key}={p.Value}"))} {logEvent.Exception}");
    }
}

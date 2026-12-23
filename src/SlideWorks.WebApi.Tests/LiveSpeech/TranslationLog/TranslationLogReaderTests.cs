using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech.TranslationLog;

// The real reader over CaptionLines and CaptionDeliveries (SW-1462 C1, C4): which talks are listed and which lines a talk
// answers. Ada is the admin; decks are Sam's unless a test says so, so every talk is on another person's deck. Tests share one
// host, so each seeds its own runs at its own times and asserts only on them.
[TestFixture]
public class TranslationLogReaderTests : ApiTestFixture
{
    private const string BASE = "/api/admin/translation-log";

    protected override TestUser SignedInAs => TestUser.Ada;

    private HttpClient _sam = null!;

    [OneTimeSetUp]
    public void SignInSam() => _sam = ClientFor(TestUser.Sam);

    [OneTimeTearDown]
    public void SignOutSam() => _sam.Dispose();

    [Test]
    public async Task List_WhenTwoRunsLoggedAndOneNot_ShouldListOnlyLoggedNewestFirst()
    {
        var deck = await LoggedTalks.DeckAsync(_sam, "Team offsite");
        var start = Clock.GetUtcNow().AddDays(1);
        var older = await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Full(1, start), LoggedTalks.AsHeard(2, start.AddSeconds(6)));
        var newer = await LoggedTalks.RunAsync(Factory.Services, deck,
            LoggedTalks.Unlogged(1, start.AddHours(1)),
            new SeedLine(2, "th", 3, start.AddHours(1).AddSeconds(5), Logged: true, "สวัสดี",
                Deliveries: [new SeedDelivery("en", "Hello", TranslationOutcome.Translated, "hy-mt2-1.8b", 200, 1)]),
            LoggedTalks.Full(3, start.AddHours(1).AddSeconds(9)));
        var unlogged = await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Unlogged(1, start.AddHours(2)));

        var talks = (await ListAsync()).GetProperty("talks").EnumerateArray().ToList();

        var ids = talks.Select(t => t.GetProperty("runId").GetString()).ToList();
        ids.ShouldNotContain(unlogged.ToString());
        ids.IndexOf(newer.ToString()).ShouldBeLessThan(ids.IndexOf(older.ToString()));
        ids.ShouldContain(older.ToString());
        var row = talks.Single(t => t.GetProperty("runId").GetString() == newer.ToString());
        row.GetProperty("deckId").GetString().ShouldBe(deck);
        row.GetProperty("deckTitle").GetString().ShouldBe("Team offsite");
        // Started is the first logged line, not the unlogged line before it.
        row.GetProperty("started").GetString().ShouldBe(DisplayDate.Format(start.AddHours(1).AddSeconds(5)));
        // Heard languages first, then delivery languages, each in ordinal order; the unlogged line's "fr" is left out.
        Strings(row.GetProperty("languages")).ShouldBe(["en", "th", "ja"]);
        row.GetProperty("lines").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task List_WhenRunCleared_ShouldNotListIt()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var start = Clock.GetUtcNow().AddDays(2);
        var cleared = await LoggedTalks.RunAsync(Factory.Services, deck,
            LoggedTalks.Full(1, start) with { Heard = null, Cleaned = null, Revised = null, LogClearedAt = start.AddDays(1) });
        var kept = await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Full(1, start.AddMinutes(1)));

        var ids = (await ListAsync()).GetProperty("talks").EnumerateArray().Select(t => t.GetProperty("runId").GetString()).ToList();

        ids.ShouldNotContain(cleared.ToString());
        ids.ShouldContain(kept.ToString());
        (await Client.GetAsync($"{BASE}/{cleared}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task List_WhenOwnerDeletesDeck_ShouldHideTalkAndReturn404ForReadsAndExports()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var run = await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Full(1, Clock.GetUtcNow().AddDays(-1)));
        var paths = new[] { $"{BASE}/{run}", $"{BASE}/{run}/export?format=csv", $"{BASE}/{run}/export?format=json" };

        (await ListAsync()).GetProperty("talks").EnumerateArray().Select(t => t.GetProperty("runId").GetString()).ShouldContain(run.ToString());
        foreach (var path in paths)
        {
            using var response = await Client.GetAsync(path);
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        using var deleted = await _sam.SendAsync(request);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());

        (await ListAsync()).GetProperty("talks").EnumerateArray().Select(t => t.GetProperty("runId").GetString()).ShouldNotContain(run.ToString());
        foreach (var path in paths)
        {
            using var response = await Client.GetAsync(path);
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound, await response.Content.ReadAsStringAsync());
            (await ErrorOfAsync(response)).Error.ShouldBe("That talk has no log.");
        }
    }

    [Test]
    public async Task List_WhenSwitchOff_ShouldSayOffAndStillListOldTalks()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var run = await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Full(1, Clock.GetUtcNow().AddDays(3)));
        (await Client.PutAsJsonAsync("/api/admin/translations/log", new { on = true })).EnsureSuccessStatusCode();
        (await ListAsync()).GetProperty("on").GetBoolean().ShouldBeTrue();

        (await Client.PutAsJsonAsync("/api/admin/translations/log", new { on = false })).EnsureSuccessStatusCode();
        var list = await ListAsync();

        list.GetProperty("on").GetBoolean().ShouldBeFalse();
        list.GetProperty("talks").EnumerateArray().Select(t => t.GetProperty("runId").GetString()).ShouldContain(run.ToString());
    }

    [Test]
    public async Task Talk_WhenLogged_ShouldAnswerLinesInSeqOrderWithDeliveriesInLanguageOrder()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var start = Clock.GetUtcNow();
        // Seeded out of order, deliveries out of language order; only line 2 went to German; line 1's cleaned text is empty,
        // which is not the same as null.
        var run = await LoggedTalks.RunAsync(Factory.Services, deck,
            new SeedLine(2, "en", 4, start.AddSeconds(75), Logged: true, "and search", "And search.", Revised: "And then search.",
                CleanupOutcome: CleanupOutcome.TimedOut,
                Deliveries:
                [
                    new SeedDelivery("th", "และการค้นหา", TranslationOutcome.Translated, "hy-mt2-1.8b", 388, 2),
                    new SeedDelivery("de", "Und Suche.", TranslationOutcome.NotSupported, null, 0, 1),
                    new SeedDelivery("ja", null, TranslationOutcome.TimedOut, "hy-mt2-1.8b", 1500, 4),
                ]),
            new SeedLine(1, "en", 3, start, Logged: true, "um", "", CleanupOutcome: CleanupOutcome.Empty,
                Deliveries:
                [
                    new SeedDelivery("th", "อืม", TranslationOutcome.Translated, "hy-mt2-1.8b", 100, 1),
                    new SeedDelivery("ja", "えっと", TranslationOutcome.Translated, "hy-mt2-1.8b", 90, 1),
                ]));

        var talk = await TalkAsync(run);

        talk.GetProperty("runId").GetString().ShouldBe(run.ToString());
        talk.GetProperty("deckId").GetString().ShouldBe(deck);
        talk.GetProperty("deckTitle").GetString().ShouldBe("Q3 roadmap");
        talk.GetProperty("started").GetString().ShouldBe(DisplayDate.Format(start));
        Strings(talk.GetProperty("languages")).ShouldBe(["de", "ja", "th"]);
        var lines = talk.GetProperty("lines").EnumerateArray().ToList();
        lines.Select(l => l.GetProperty("seq").GetInt32()).ShouldBe([1, 2]);
        var first = lines[0];
        (first.GetProperty("at").GetString(), first.GetProperty("slide").GetInt32(), first.GetProperty("heardLang").GetString()).ShouldBe(("00:00", 3, "en"));
        first.GetProperty("cleaned").GetString().ShouldBe("");
        first.GetProperty("revised").ValueKind.ShouldBe(JsonValueKind.Null);
        first.GetProperty("cleanupOutcome").GetString().ShouldBe("empty");
        first.GetProperty("deliveries").EnumerateArray().Select(d => d.GetProperty("lang").GetString()).ShouldBe(["ja", "th"]);
        var second = lines[1];
        (second.GetProperty("at").GetString(), second.GetProperty("heard").GetString(), second.GetProperty("cleaned").GetString(), second.GetProperty("revised").GetString())
            .ShouldBe(("01:15", "and search", "And search.", "And then search."));
        second.GetProperty("cleanupOutcome").GetString().ShouldBe("timedOut");
        var deliveries = second.GetProperty("deliveries").EnumerateArray().ToList();
        deliveries.Select(d => d.GetProperty("lang").GetString()).ShouldBe(["de", "ja", "th"]);
        deliveries[0].GetProperty("outcome").GetString().ShouldBe("notSupported");
        deliveries[0].GetProperty("model").ValueKind.ShouldBe(JsonValueKind.Null);
        deliveries[1].GetProperty("text").ValueKind.ShouldBe(JsonValueKind.Null);
        (deliveries[1].GetProperty("outcome").GetString(), deliveries[1].GetProperty("model").GetString(), deliveries[1].GetProperty("translateMs").GetInt32(), deliveries[1].GetProperty("sendMs").GetInt32())
            .ShouldBe(("timedOut", "hy-mt2-1.8b", 1500, 4));
        deliveries[2].GetProperty("text").GetString().ShouldBe("และการค้นหา");
    }

    [Test]
    public async Task Talk_WhenSwitchTurnedOnMidRun_ShouldLeaveOutUnloggedLines()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var start = Clock.GetUtcNow();
        var run = await LoggedTalks.RunAsync(Factory.Services, deck,
            LoggedTalks.Unlogged(1, start),
            LoggedTalks.Unlogged(2, start.AddSeconds(4)) with { Heard = "kept by Keep the transcript" },
            LoggedTalks.Full(3, start.AddSeconds(10)),
            LoggedTalks.AsHeard(4, start.AddSeconds(14)));

        var talk = await TalkAsync(run);

        var lines = talk.GetProperty("lines").EnumerateArray().ToList();
        lines.Select(l => l.GetProperty("seq").GetInt32()).ShouldBe([3, 4]);
        lines.Select(l => l.GetProperty("at").GetString()).ShouldBe(["00:00", "00:04"]);
        talk.GetProperty("started").GetString().ShouldBe(DisplayDate.Format(start.AddSeconds(10)));
        Strings(talk.GetProperty("languages")).ShouldBe(["ja", "th"]);
    }

    [Test]
    public async Task Talk_WhenUnknownRun_ShouldAnswer404NoLog()
    {
        using var response = await Client.GetAsync($"{BASE}/{Guid.NewGuid()}");

        (await ErrorOfAsync(response)).ShouldBe((HttpStatusCode.NotFound, "That talk has no log."));
    }

    [Test]
    public async Task Talk_WhenRunOnlyHasUnloggedLines_ShouldAnswer404NoLog()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var run = await LoggedTalks.RunAsync(Factory.Services, deck,
            LoggedTalks.Unlogged(1, Clock.GetUtcNow()) with { Heard = "kept by Keep the transcript" });

        using var response = await Client.GetAsync($"{BASE}/{run}");

        (await ErrorOfAsync(response)).ShouldBe((HttpStatusCode.NotFound, "That talk has no log."));
    }

    [Test]
    public async Task Talk_WhenOverAnHour_ShouldFormatAtAsHours()
    {
        var deck = await LoggedTalks.DeckAsync(_sam);
        var start = Clock.GetUtcNow();
        var run = await LoggedTalks.RunAsync(Factory.Services, deck,
            LoggedTalks.Full(1, start),
            LoggedTalks.Full(2, start.AddMinutes(59).AddSeconds(59)),
            LoggedTalks.Full(3, start.AddHours(1)),
            LoggedTalks.Full(4, start.AddHours(1).AddMinutes(2).AddSeconds(3)),
            LoggedTalks.Full(5, start.AddHours(12).AddSeconds(7)));

        var talk = await TalkAsync(run);

        talk.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("at").GetString())
            .ShouldBe(["00:00", "59:59", "1:00:00", "1:02:03", "12:00:07"]);
    }

    private async Task<JsonElement> ListAsync()
    {
        using var response = await Client.GetAsync(BASE);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<JsonElement> TalkAsync(Guid run)
    {
        using var response = await Client.GetAsync($"{BASE}/{run}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<(HttpStatusCode Status, string Error)> ErrorOfAsync(HttpResponseMessage response)
        => (response.StatusCode, (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error);

    private static List<string?> Strings(JsonElement array) => array.EnumerateArray().Select(e => e.GetString()).ToList();

    // Its own host: the hundred talks it seeds would push the other tests' talks out of the list.
    [TestFixture]
    public class WhenManyTalks : ApiTestFixture
    {
        protected override TestUser SignedInAs => TestUser.Ada;

        [Test]
        public async Task List_WhenMoreThan100Talks_ShouldListNewest100()
        {
            var deck = await LoggedTalks.DeckAsync(Client);
            var start = Clock.GetUtcNow();
            var runs = new List<Guid>();
            for (var i = 0; i < 101; i++)
            {
                runs.Add(await LoggedTalks.RunAsync(Factory.Services, deck, LoggedTalks.Full(1, start.AddMinutes(i))));
            }

            using var response = await Client.GetAsync(BASE);

            var ids = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("talks").EnumerateArray()
                .Select(t => t.GetProperty("runId").GetString()).ToList();
            ids.ShouldBe(Enumerable.Reverse(runs).Take(100).Select(r => (string?)r.ToString()).ToList());
        }
    }
}

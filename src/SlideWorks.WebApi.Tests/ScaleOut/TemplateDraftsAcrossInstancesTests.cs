using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Template draft writes as two pods make them (SW-1857, lock template:<id>): a save and a discard made from the same
// revision cannot both pass the revision check.
[TestFixture]
[NeedsRedis]
[CancelAfter(120000)]
public class TemplateDraftsAcrossInstancesTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task DiscardDraft_WhenASaveRacesIt_ShouldRefuseTheSecondWriter()
    {
        var rendezvous = new GuardedReadRendezvous(sql => sql.Contains("FROM \"Templates\"", StringComparison.Ordinal));
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));
        using var onA = pods.A.ClientFor(TestUser.Sam);
        using var onB = pods.B.ClientFor(TestUser.Sam);
        var created = await onA.PostAsJsonAsync("/api/templates", new { basedOn = "talk", name = "Mine" });
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
        (await onA.PostAsync($"/api/templates/{id}/publish", null)).EnsureSuccessStatusCode();
        var view = await onA.GetFromJsonAsync<JsonElement>($"/api/templates/{id}");
        var revision = view.GetProperty("revision").GetInt32();
        var manifest = JsonNode.Parse(view.GetProperty("manifest").GetRawText())!;
        manifest["purpose"] = "Changed";
        rendezvous.Arm($"template:{id}");

        var save = onA.PutAsJsonAsync($"/api/templates/{id}", new { manifest, revision });
        await rendezvous.HeldAsync();
        var discard = onB.PostAsJsonAsync($"/api/templates/{id}/discard-draft", new { revision });
        await Task.WhenAll(save, discard);

        (await save).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await discard).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }
}

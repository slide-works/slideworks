using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Usage;

// A switch changed on one pod reaches the other through UsageChanged, well before its own read each minute.
[TestFixture]
[CancelAfter(60000)]
public class UsageSwitchAcrossInstancesTests
{
    [Test]
    public async Task Put_WhenTurnedOffOnInstanceA_ShouldStopInstanceB(CancellationToken cancellationToken)
    {
        var clock = new FakeTimeProvider(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));
        await using var pods = await TwoInstances.StartAsync(clock);
        using var onA = pods.A.ClientFor(TestUser.Ada);
        using var onB = pods.B.ClientFor(TestUser.Ada);
        (await SendsAsync(onB, cancellationToken)).ShouldBeTrue();

        (await onA.PutAsJsonAsync("/api/admin/usage", new { on = false }, cancellationToken)).EnsureSuccessStatusCode();

        // The signal crosses Redis, so B follows a moment later.
        await Bounded.UntilAsync(async () => !await SendsAsync(onB, cancellationToken), "Instance B stopping", TimeSpan.FromSeconds(20));
    }

    private static async Task<bool> SendsAsync(HttpClient client, CancellationToken cancellationToken) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/me", cancellationToken)).GetProperty("usage").ValueKind == JsonValueKind.Object;
}

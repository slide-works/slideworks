using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The speech-models write lock (C6): two admins adding the same id at once, on two pods, get one 200 and one 409, not a
// 500 from the primary key. The two pods are two hosts on one database, so no process-local gate can serialise them. The
// first writer is held right after its duplicate-id read and let go only once the database shows the second writer either
// ran the same read (no lock: both have checked the id is free) or is queued on the speech-models advisory lock.
[TestFixture]
[NeedsRedis]
[CancelAfter(120000)]
public class SpeechModelsRaceTests
{
    private const string MODELS = "/api/admin/speech/models";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task Add_WhenTwoPodsAddTheSameIdAtOnce_ShouldAcceptOneAndRefuseTheOther()
    {
        var rendezvous = new GuardedReadRendezvous(IsDuplicateIdRead);
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));
        using var onA = pods.A.ClientFor(TestUser.Ada);
        using var onB = pods.B.ClientFor(TestUser.Ada);
        (await onA.GetAsync("/api/speech/models")).EnsureSuccessStatusCode();
        using (var scope = pods.A.Services.CreateScope())
        {
            rendezvous.Arm(scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetConnectionString()!, "speech-models");
        }

        var first = onA.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("race-model", "en"));
        await rendezvous.HeldAsync();
        var second = onB.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("race-model", "en"));
        var responses = await Task.WhenAll(first, second);

        responses.Select(r => r.StatusCode).Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
    }

    // AddAsync's check that the id is free: SELECT EXISTS (... FROM "SpeechModels" ... WHERE ."Id" = @id).
    private static bool IsDuplicateIdRead(string sql)
        => sql.Contains("FROM \"SpeechModels\"", StringComparison.Ordinal) && sql.Contains("\"Id\" = ", StringComparison.Ordinal);
}

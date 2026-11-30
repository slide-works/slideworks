using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The speech-models write lock (C6): two admins adding the same id at once, as on two pods, get one 200 and one 409, not a
// 500 from the primary key. Both writers are held at the read/write boundary, so each has checked that the id is free.
[TestFixture]
public class SpeechModelsRaceTests : ApiTestFixture
{
    private const string MODELS = "/api/admin/speech/models";

    private readonly HoldFirstSaveUntilSecondTransaction _rendezvous = new(entity => entity is SpeechModelRow { Id: "race-model" });

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_rendezvous));

    [Test]
    public async Task Add_WhenTwoAdminsAddTheSameIdAtOnce_ShouldAcceptOneAndRefuseTheOther()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.GetAsync("/api/speech/models")).EnsureSuccessStatusCode();
        _rendezvous.Arm();

        var statuses = await Task.WhenAll(Enumerable.Range(0, 2).Select(async _ =>
        {
            using var response = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("race-model", "en"));
            return response.StatusCode;
        }));

        statuses.Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
    }
}

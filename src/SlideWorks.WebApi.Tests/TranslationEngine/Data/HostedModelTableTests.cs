using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Data;

// The TranslationHostedModels table (SW-1261 C2): at most one live row per remote model, enforced by the index that also
// refuses a race between two adds. Rows go in through HostedModelRowSeed, the one test writer of this table; each test uses
// remote models of its own, since the fixture shares one database.
[TestFixture]
public class HostedModelTableTests : ApiTestFixture
{
    private HostedModelRowSeed Seed => new(Factory.Services);

    [Test]
    public async Task Insert_WhenSecondLiveRowHasTheSameRemoteModel_ShouldBeRefusedByTheIndex()
    {
        await Seed.AddAsync("or-table-first", "acme/table-dup");

        var failure = await Should.ThrowAsync<DbUpdateException>(() => Seed.AddAsync("or-table-second", "acme/table-dup"));

        failure.ToString().ShouldContain("RemoteModel");
    }

    [Test]
    public async Task Insert_WhenTheFirstRowWasRemoved_ShouldAllowTheSameRemoteModel()
    {
        await Seed.AddAsync("or-table-old", "acme/table-again");
        await Seed.RemoveAsync("or-table-old");

        await Seed.AddAsync("or-table-new", "acme/table-again");

        var models = Factory.Services.GetRequiredService<SlideWorks.WebApi.Features.TranslationEngine.TranslationModels>();
        models.Find("or-table-new").ShouldNotBeNull();
        models.Find("or-table-old").ShouldBeNull();
    }

    [Test]
    public async Task Insert_WhenTheIdIsTakenByARemovedRow_ShouldBeRefusedByTheKey()
    {
        await Seed.AddAsync("or-table-keep-id", "acme/table-key");
        await Seed.RemoveAsync("or-table-keep-id");

        await Should.ThrowAsync<DbUpdateException>(() => Seed.AddAsync("or-table-keep-id", "acme/table-key-other"));
    }
}

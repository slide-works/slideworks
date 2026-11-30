using System.Security.Cryptography;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Templates.Assets;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Templates;

// ITemplateAssets.StoreAsync, the way in for a caller that has already checked who owns the template (a bundle
// import), and where TemplateAssetStore puts a file. Art goes through a RefusingAssetCheck, so a test can refuse it.
[TestFixture]
public class TemplateAssetStoreTests : ApiTestFixture
{
    private const string MANIFEST = """{"name":"Northwind"}""";
    private const string ASSET = "0123456789abcdef0123456789abcdef";

    private readonly RefusingAssetCheck _art = new(TemplateAssetKind.Art);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<IAssetCheck>(_art);
        services.Decorate<IBlobStore>((_, inner) => new StagingStrandingBlobStore(inner));
        services.ConfigureAppDbContext(options => options.AddInterceptors(_lost));
    };

    private readonly LostAcknowledgement _lost = new();

    private StagingStrandingBlobStore Stranding => (StagingStrandingBlobStore)Factory.Services.GetRequiredService<IBlobStore>();

    [TearDown]
    public void AcceptAgain()
    {
        _art.Accept();
        Stranding.Arm(false);
        Stranding.Clean();
    }

    [Test]
    public async Task Store_WhenTheCheckAccepts_ShouldStoreTheFileUnconfirmedUnderItsHash()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);
        var font = FontFixtures.Normal();
        var sha256 = Convert.ToHexStringLower(SHA256.HashData(font));

        var stored = await StoreAsync(template, TemplateAssetKind.Font, "fonts/inter.woff2", font);

        stored.AssetId.ShouldBe(sha256[..32]);
        stored.Kind.ShouldBe(TemplateAssetKind.Font);
        stored.FileName.ShouldBe("fonts/inter.woff2");
        stored.ContentType.ShouldBe("font/woff2");
        stored.Bytes.ShouldBe(font.Length);
        var asset = (await AssetsAsync(template)).ShouldHaveSingleItem();
        asset.Sha256.ShouldBe(sha256);
        asset.RightsConfirmed.ShouldBeFalse();
        asset.CreatedAt.ShouldBe(Clock.GetUtcNow());
        var key = TemplateAssetStore.KeyFor(template, stored.AssetId);
        key.ShouldBe($"templates/{template}/{sha256[..32]}");
        (await StoredFiles.ReadAsync(Factory.Services, key)).ShouldBe(font);
    }

    // Best-effort staging cleanup: the blob and the row are committed, so a staging file that will not delete (a folder now stands
    // where it was) must not fail the store. The result, the row and the stored bytes are those of a clean store.
    [Test]
    public async Task Store_WhenTheStagingFileWillNotDelete_ShouldStillStoreTheAssetAndServeItsBytes()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);
        var font = FontFixtures.Normal();
        Stranding.Arm();

        var stored = await StoreAsync(template, TemplateAssetKind.Font, "fonts/inter.woff2", font);

        Stranding.Stranded.ShouldHaveSingleItem("the delete of the staging file was made to fail");
        stored.Bytes.ShouldBe(font.Length);
        (await AssetsAsync(template)).ShouldHaveSingleItem().Sha256.ShouldBe(Convert.ToHexStringLower(SHA256.HashData(font)));
        (await StoredFiles.ReadAsync(Factory.Services, TemplateAssetStore.KeyFor(template, stored.AssetId))).ShouldBe(font);
    }

    // The lost acknowledgement after a real commit: the store throws, but the row, the blob and the asset's GET all survive.
    [Test]
    public async Task Store_WhenTheCommitIsAcknowledgedLost_ShouldKeepTheRowTheBlobAndServeTheAsset()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);
        var font = FontFixtures.Normal();
        var assetId = Convert.ToHexStringLower(SHA256.HashData(font))[..TemplateAsset.ID_LENGTH];
        _lost.Arm();

        await Should.ThrowAsync<IOException>(() => StoreAsync(template, TemplateAssetKind.Font, "fonts/inter.woff2", font));

        (await AssetsAsync(template)).ShouldHaveSingleItem().Id.ShouldBe(assetId);
        (await StoredFiles.ReadAsync(Factory.Services, TemplateAssetStore.KeyFor(template, assetId))).ShouldBe(font);
        (await Client.GetByteArrayAsync($"/api/templates/{template}/assets/{assetId}")).ShouldBe(font);
    }

    [Test]
    public async Task Store_WhenTheCheckRefuses_ShouldStoreNothing()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);
        _art.Refuse(TemplateErrorCodes.NOT_AN_IMAGE);

        var refusal = await Should.ThrowAsync<TemplateRefusedException>(() => StoreAsync(template, TemplateAssetKind.Art, "art/title.png", Png()));

        refusal.Code.ShouldBe(TemplateErrorCodes.NOT_AN_IMAGE);
        refusal.Message.ShouldBe("Logos and art must be SVG, PNG or WebP files.");
        (await AssetsAsync(template)).ShouldBeEmpty();
        (await StoredFiles.TemplateBlobExistsAsync(Factory.Services, template, Png())).ShouldBeFalse("the refused file's own hash key must hold nothing");
    }

    [Test]
    public async Task Store_WhenTheFileIsOverTheLimit_ShouldRefuseBeforeTheCheck()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);

        var refusal = await Should.ThrowAsync<TemplateRefusedException>(() => StoreAsync(template, TemplateAssetKind.Art, "art/huge.png", new byte[(10 * 1024 * 1024) + 1]));

        refusal.Code.ShouldBe(TemplateErrorCodes.FILE_TOO_LARGE);
        refusal.Message.ShouldBe("This file is too large. The limit is 10 MB.");
        _art.LastLength().ShouldNotBe((10 * 1024 * 1024) + 1, "the check never sees a file over the limit");
        (await AssetsAsync(template)).ShouldBeEmpty();
    }

    [Test]
    public async Task Store_WhenTheFileIsExactlyAtTheLimit_ShouldStoreIt()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);

        var stored = await StoreAsync(template, TemplateAssetKind.Art, "art/big.png", new byte[10 * 1024 * 1024]);

        stored.Bytes.ShouldBe(10 * 1024 * 1024);
        _art.LastLength().ShouldBe(10 * 1024 * 1024);
    }

    [Test]
    public async Task Store_WhenTheTemplateIsUnknown_ShouldBeNotFound()
    {
        var thrown = await Should.ThrowAsync<NotFoundException>(() => StoreAsync("../../etc", TemplateAssetKind.Art, "title.png", Png()));

        thrown.Message.ShouldBe("Template not found");
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase("a\nb.png")]
    public async Task Store_WhenTheFileNameIsNotALabel_ShouldRefuse(string fileName)
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);

        await Should.ThrowAsync<BadRequestException>(() => StoreAsync(template, TemplateAssetKind.Art, fileName, Png()));

        (await AssetsAsync(template)).ShouldBeEmpty();
    }

    [TestCase("../tpl_abc", ASSET)]
    [TestCase("tpl_abc/..", ASSET)]
    [TestCase("images", ASSET)]
    [TestCase("", ASSET)]
    [TestCase("tpl_abc", "..")]
    [TestCase("tpl_abc", "0123456789ABCDEF0123456789ABCDEF")]
    [TestCase("tpl_abc", "0123456789abcdef0123456789abcde")]
    [TestCase("tpl_abc", "0123456789abcdef0123456789abcd/f")]
    public void KeyFor_WhenAnIdIsNotOurs_ShouldThrow(string templateId, string assetId)
    {
        Should.Throw<InvalidOperationException>(() => TemplateAssetStore.KeyFor(templateId, assetId));
    }

    private async Task<StoredAsset> StoreAsync(string template, TemplateAssetKind kind, string fileName, byte[] bytes)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        using var content = new MemoryStream(bytes, writable: false);
        return await scope.ServiceProvider.GetRequiredService<ITemplateAssets>().StoreAsync(template, kind, fileName, content, CancellationToken.None);
    }

    private async Task<IReadOnlyList<TemplateAsset>> AssetsAsync(string template)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().TemplateAssets.AsNoTracking().Where(a => a.TemplateId == template).ToListAsync();
    }

    // A real PNG of one pixel.
    private static byte[] Png()
        => Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    private sealed class LostAcknowledgement : DbTransactionInterceptor
    {
        private int _armed;

        public void Arm() => Volatile.Write(ref _armed, 1);

        public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
            => Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The commit's acknowledgement was lost.")
                : base.TransactionCommittedAsync(transaction, eventData, cancellationToken);
    }
}

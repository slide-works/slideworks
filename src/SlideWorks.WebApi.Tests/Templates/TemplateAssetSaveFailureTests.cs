using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Templates.Assets;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Templates;

// Saving a template asset places its blob first, then writes the row. A save that throws before the commit leaves a
// transaction that cannot commit, so the blob this call placed is an orphan and is deleted. A commit that throws is
// ambiguous (the row may have committed and refer to the blob), so the blob stays.
[TestFixture]
[CancelAfter(30000)]
public class TemplateAssetSaveFailureTests : ApiTestFixture
{
    private readonly FailingAssetWrite _failing = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_failing));

    [Test]
    public async Task Upload_WhenTheRowsSaveThrows_ShouldDeleteTheBlobItPlaced()
    {
        var (template, svg) = await ArrangeAsync(1);
        _failing.Arm(FailureAt.Save);

        using var response = await UploadAsync(template, svg);

        response.IsSuccessStatusCode.ShouldBeFalse();
        (await StoredFiles.TemplateBlobExistsAsync(Factory.Services, template, svg)).ShouldBeFalse("nothing can commit, so the blob is an orphan");
        (await RowCountAsync(template)).ShouldBe(0);
    }

    [Test]
    public async Task Upload_WhenTheCommitThrows_ShouldKeepTheBlob()
    {
        var (template, svg) = await ArrangeAsync(3);
        _failing.Arm(FailureAt.Commit);

        using var response = await UploadAsync(template, svg);

        response.IsSuccessStatusCode.ShouldBeFalse();
        (await StoredFiles.TemplateBlobExistsAsync(Factory.Services, template, svg)).ShouldBeTrue("the commit's outcome is unknown, so the blob stays for reconciliation");
    }

    private async Task<(string Template, byte[] Svg)> ArrangeAsync(int size)
        => (await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, """{"name":"Northwind"}"""),
            Encoding.UTF8.GetBytes($"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}"><rect width="{size}" height="{size}"/></svg>"""));

    private async Task<HttpResponseMessage> UploadAsync(string template, byte[] bytes)
    {
        var started = await Client.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind = "logo", fileName = "mark.svg", rightsConfirmed = false });
        started.StatusCode.ShouldBe(HttpStatusCode.Created, await started.Content.ReadAsStringAsync());
        var url = (await started.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;
        using var http = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var content = new ByteArrayContent(bytes);
        return await http.PutAsync(url, content);
    }

    private async Task<int> RowCountAsync(string template)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().TemplateAssets.CountAsync(a => a.TemplateId == template);
    }

    private enum FailureAt
    {
        None,
        Save,
        Commit,
    }

    // Fails only the asset's own write: the save that adds a TemplateAsset row (before the commit), or the commit that follows
    // it (after the database committed, so the acknowledgement is lost, as ImageCommitFailureTests does).
    private sealed class FailingAssetWrite : DbTransactionInterceptor, ISaveChangesInterceptor
    {
        private int _failAt;
        private int _assetSaved;

        public void Arm(FailureAt at) => Volatile.Write(ref _failAt, (int)at);

        public ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<TemplateAsset>().All(e => e.State != EntityState.Added))
            {
                return ValueTask.FromResult(result);
            }
            Volatile.Write(ref _assetSaved, 1);
            if (Interlocked.CompareExchange(ref _failAt, (int)FailureAt.None, (int)FailureAt.Save) == (int)FailureAt.Save)
            {
                throw new IOException("The row could not be saved.");
            }
            return ValueTask.FromResult(result);
        }

        public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
        {
            if (Volatile.Read(ref _assetSaved) == 1 && Interlocked.CompareExchange(ref _failAt, (int)FailureAt.None, (int)FailureAt.Commit) == (int)FailureAt.Commit)
            {
                throw new IOException("The commit's acknowledgement was lost.");
            }
            return base.TransactionCommittedAsync(transaction, eventData, cancellationToken);
        }
    }
}

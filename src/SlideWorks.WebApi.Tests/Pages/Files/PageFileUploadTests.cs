using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Files;

// Uploading a page file and reading it back (C1).
[TestFixture]
public class PageFileUploadTests : PageFileTestBase
{
    private const string TOO_LARGE = "That file is over 10 MB.";

    [Test]
    public async Task Upload_WhenTheFileFits_ShouldAnswerItsView()
    {
        var bytes = Encoding.UTF8.GetBytes("print('héllo')\n");

        using var response = await PostFileAsync(Client, "numbers.py", new ByteArrayContent(bytes));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), PageScreenShapes.EDITOR_FILE)));
        JsonShape.AssertMatches(view, sample.RootElement.GetProperty("files")[0], PageScreenShapes.EDITOR_FILE);
        Id(view).ShouldStartWith("pf_");
        view.GetProperty("name").GetString().ShouldBe("numbers.py");
        view.GetProperty("bytes").GetInt64().ShouldBe(bytes.Length);
        view.GetProperty("isText").GetBoolean().ShouldBeTrue();
        view.GetProperty("sha256").GetString().ShouldBe(Convert.ToHexStringLower(SHA256.HashData(bytes)));
        view.GetProperty("changed").GetString().ShouldBe($"just now, {TestUser.Sam.Name} via the web");
    }

    [TestCase(new byte[] { 65, 0, 66 })]
    [TestCase(new byte[] { 0xff, 0xfe, 0x41 })]
    public async Task Upload_WhenNotUtf8TextOrHoldingANul_ShouldNotBeText(byte[] bytes)
    {
        using var response = await PostFileAsync(Client, "data.bin", new ByteArrayContent(bytes));

        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("isText").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Upload_WhenSentAsAForm_ShouldKeepTheBytes()
    {
        var content = new StringContent("a=1&b=2", Encoding.UTF8, "application/x-www-form-urlencoded");

        using var response = await PostFileAsync(Client, "form.txt", content);

        var id = Id(await response.Content.ReadFromJsonAsync<JsonElement>());
        (await Client.GetStringAsync($"/api/page-files/{id}/content")).ShouldBe("a=1&b=2");
    }

    [Test]
    public async Task Upload_WhenExactlyTheLimit_ShouldBeKept()
    {
        using var response = await PostFileAsync(Client, "full.bin", new ByteArrayContent(new byte[PageLimits.FILE_BYTES_MAX]));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Upload_WhenOverTheLimit_ShouldRefuse()
    {
        using var response = await PostFileAsync(Client, "big.bin", new ByteArrayContent(new byte[PageLimits.FILE_BYTES_MAX + 1]));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldSayAsync(response, "file_too_large", TOO_LARGE);
    }

    // A body with no Content-Length, and one longer than it says: the bytes are counted as they arrive.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Upload_WhenTheLengthHeaderIsMissingOrShort_ShouldStillRefuseOverTheLimit(bool claimsShort)
    {
        var content = new StreamContent(new MemoryStream(new byte[PageLimits.FILE_BYTES_MAX + 1]));
        content.Headers.ContentLength = claimsShort ? 3 : null;

        using var response = await PostFileAsync(Client, "big.bin", content);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldSayAsync(response, "file_too_large", TOO_LARGE);
    }

    [TestCase("")]
    [TestCase(".")]
    [TestCase("..")]
    [TestCase("a/b.py")]
    [TestCase("..\\b.py")]
    [TestCase("a\nb.py")]
    [TestCase("this-name-is-121-characters-long-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx")]
    public async Task Upload_WhenTheNameCantBeUsed_ShouldRefuse(string name)
    {
        using var response = await PostFileAsync(Client, name, new ByteArrayContent([1]));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldSayAsync(response, "file_name_invalid", "That file name can't be used.");
    }

    [Test]
    public async Task Upload_WhenCutOffHalfWay_ShouldLeaveNoRow()
    {
        var before = await RowsAsync();

        await Should.ThrowAsync<IOException>(() => WithFilesAsync(TestUser.Sam, (files, actor) => files.UploadAsync(actor, "cut.bin", new CutOffStream(), CancellationToken.None)));

        (await RowsAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Content_WhenTheNameHasAQuoteAndNonAscii_ShouldBeAnAttachmentNamingIt()
    {
        const string NAME = "résumé \"v2\".csv";
        var id = await UploadIdAsync(Client, NAME, "a,b");

        using var response = await Client.GetAsync($"/api/page-files/{id}/content");

        var disposition = response.Content.Headers.ContentDisposition.ShouldNotBeNull();
        disposition.DispositionType.ShouldBe("attachment");
        disposition.FileNameStar.ShouldBe(NAME);
        disposition.FileName.ShouldBe("r_sum_ \\\"v2\\\".csv");
        response.Headers.GetValues("X-Content-Type-Options").ShouldBe(["nosniff"]);
        response.Headers.GetValues("Content-Security-Policy").ShouldBe(["default-src 'none'; sandbox"]);
        response.Headers.CacheControl!.ToString().ShouldBe("no-store, private");
    }

    [Test]
    public async Task UploadToken_WhenUsedTwice_ShouldBeNotFound()
    {
        var page = await CreatePageAsync(Client);
        var link = await WithFilesAsync(TestUser.Sam, (files, actor) => files.StartUploadAsync(actor, Id(page), "run.py"));
        using var curl = Factory.CreateClient();

        using var first = await curl.PutAsync(PathOf(link), new ByteArrayContent([65]));
        using var second = await curl.PutAsync(PathOf(link), new ByteArrayContent([66]));

        link.ExpiresLabel.ShouldBe("in 10 minutes");
        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await first.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("changed").GetString().ShouldBe($"just now, {TestUser.Sam.Name} via MCP");
        second.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        // The finished file is unattached until a save joins it.
        FileIds(await GetPageAsync(Client, page)).ShouldBeEmpty();
        using var save = await SaveAsync(Client, page, [Id(view)]);
        save.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task UploadToken_WhenExpired_ShouldBeNotFound()
    {
        var page = await CreatePageAsync(Client);
        var link = await WithFilesAsync(TestUser.Sam, (files, actor) => files.StartUploadAsync(actor, Id(page), "run.py"));
        Clock.Advance(TimeSpan.FromSeconds(601));
        using var curl = Factory.CreateClient();

        using var put = await curl.PutAsync(PathOf(link), new ByteArrayContent([65]));

        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task StartUpload_WhenNotTheOwner_ShouldRefuse()
    {
        var page = await CreatePageAsync(Client);
        await SetVisibilityAsync(Client, page, "public");
        using var alex = ClientFor(TestUser.Alex);
        await CreatePageAsync(alex);

        var refused = await Should.ThrowAsync<PageRefusedException>(() => WithFilesAsync(TestUser.Alex, (files, actor) => files.StartUploadAsync(actor, Id(page), "run.py")));

        refused.Code.ShouldBe(PageErrorCodes.NOT_OWNER);
    }

    [Test]
    public async Task DownloadToken_WhenExpired_ShouldBeNotFound()
    {
        var page = await CreatePageAsync(Client, await UploadIdAsync(Client, "a.txt", "same bytes"));
        var link = await WithFilesAsync(TestUser.Sam, (files, actor) => files.StartDownloadAsync(actor, FileIds(page)[0]));
        using var curl = Factory.CreateClient();

        (await curl.GetStringAsync(PathOf(link))).ShouldBe("same bytes");
        (await curl.GetStringAsync(PathOf(link))).ShouldBe("same bytes");
        Clock.Advance(TimeSpan.FromSeconds(601));
        using var late = await curl.GetAsync(PathOf(link));

        late.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private async Task<int> RowsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PageFiles.CountAsync();
    }

    // Gives some bytes and then fails, as a dropped connection does.
    private sealed class CutOffStream : MemoryStream
    {
        private bool _given;

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (_given)
            {
                throw new IOException("The connection dropped.");
            }
            _given = true;
            return ValueTask.FromResult(Math.Min(buffer.Length, 100));
        }
    }
}

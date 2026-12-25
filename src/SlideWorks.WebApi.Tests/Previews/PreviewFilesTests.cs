using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

[TestFixture]
[CancelAfter(120000)]
public class PreviewFilesTests : PreviewFixture
{
    private const string BAD_NAME = "name: must be a file name with no folder";
    private const string TOO_MANY = "files: at most 30 files and 100 MB for one preview";
    private const int TEN_MB = 10 * 1024 * 1024;

    private readonly Gate _gate = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(new CommitGate(_gate)));
    };

    [TearDown]
    public void ReleaseGate() => _gate.Release();

    private static byte[] Png(int size)
    {
        var bytes = new byte[size];
        SampleImage.Png().AsSpan(0, 12).CopyTo(bytes);
        return bytes;
    }

    [Test]
    public async Task Put_WhenTooManyOrTooBig_ShouldRefuseWithItsReason()
    {
        var many = await OpenAsync("pg_many000001");
        var heavy = await OpenAsync("pg_heavy00001");
        for (var i = 0; i < 30; i++)
        {
            (await PutAsync(many.UploadUrl, $"{i}.png", Png(100))).Status.ShouldBe(HttpStatusCode.NoContent);
        }
        for (var i = 0; i < 10; i++)
        {
            (await PutAsync(heavy.UploadUrl, $"{i}.png", Png(TEN_MB))).Status.ShouldBe(HttpStatusCode.NoContent);
        }

        var oneTooBig = await PutAsync(heavy.UploadUrl, "big.png", Png(TEN_MB + 1));
        var oneTooMany = await PutAsync(many.UploadUrl, "30.png", Png(100));
        var overTotal = await PutAsync(heavy.UploadUrl, "small.png", Png(100));
        var replaced = await PutAsync(many.UploadUrl, "0.png", Png(200));

        oneTooBig.ShouldBe((HttpStatusCode.RequestEntityTooLarge, "An image may be at most 10 MB"));
        oneTooMany.ShouldBe((HttpStatusCode.BadRequest, TOO_MANY));
        overTotal.ShouldBe((HttpStatusCode.BadRequest, TOO_MANY));
        replaced.Status.ShouldBe(HttpStatusCode.NoContent);
        (await KeysAsync(many.Id)).Count.ShouldBe(30);
        // The refused uploads and the replaced file were put too, and none of them stayed.
        (PutsFor(many.Id).Count, PutsFor(heavy.Id).Count).ShouldBe((32, 11));
        (await StoredForAsync(many.Id)).ShouldBe(await KeysAsync(many.Id), ignoreOrder: true);
        (await StoredForAsync(heavy.Id)).ShouldBe(await KeysAsync(heavy.Id), ignoreOrder: true);
    }

    // The first upload is held just before its commit. The second must wait for the preview's row, then count the first's file.
    [Test]
    public async Task Put_WhenTwoArriveAtTheFileLimit_ShouldStoreOnlyOne()
    {
        var preview = await OpenAsync("pg_race000001");
        for (var i = 0; i < 29; i++)
        {
            (await PutAsync(preview.UploadUrl, $"{i}.png", Png(100))).Status.ShouldBe(HttpStatusCode.NoContent);
        }

        _gate.Arm(CommitGate.KEY);
        var first = PutAsync(preview.UploadUrl, "first.png", Png(100));
        await _gate.EnteredAsync();
        var second = PutAsync(preview.UploadUrl, "second.png", Png(100));
        await WaitUntilDoneOrBlockedAsync(second);
        _gate.Release();
        var answers = new[] { await first, await second };

        answers.ShouldBe([(HttpStatusCode.NoContent, ""), (HttpStatusCode.BadRequest, TOO_MANY)]);
        (await KeysAsync(preview.Id)).Count.ShouldBe(30);
        (await StoredForAsync(preview.Id)).ShouldBe(await KeysAsync(preview.Id), ignoreOrder: true);
    }

    [Test]
    public async Task Put_WhenTheReplacedBlobCannotBeDeleted_ShouldStillStoreTheFile()
    {
        var preview = await OpenAsync("pg_stuck00001");
        await PutAsync(preview.UploadUrl, "chart.png", Png(100));
        var first = await KeysAsync(preview.Id);

        Blobs.RefuseNextDelete();
        var answer = await PutAsync(preview.UploadUrl, "chart.png", Png(200));

        answer.Status.ShouldBe(HttpStatusCode.NoContent);
        var second = (await KeysAsync(preview.Id)).ShouldHaveSingleItem();
        second.ShouldNotBe(first.ShouldHaveSingleItem());
        (await StoredForAsync(preview.Id)).ShouldBe([first[0], second], ignoreOrder: true);
    }

    // Completes when the call has answered, or the database has a statement waiting for a lock.
    private async Task WaitUntilDoneOrBlockedAsync(Task call)
    {
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        while (!call.IsCompleted)
        {
            var waiting = await db.Database.SqlQuery<int>($"""
                SELECT count(*)::int AS "Value" FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
                """).SingleAsync(limit.Token);
            if (waiting > 0)
            {
                return;
            }
        }
    }

    [Test]
    public async Task Put_WhenTheSameName_ShouldKeepTheLastAndDeleteTheOther()
    {
        var preview = await OpenAsync("pg_same000001");
        await PutAsync(preview.UploadUrl, "chart.png", Png(100));
        var first = await KeysAsync(preview.Id);

        await PutAsync(preview.UploadUrl, "chart.png", Png(200));
        var second = await KeysAsync(preview.Id);

        first.Count.ShouldBe(1);
        second.ShouldHaveSingleItem().ShouldNotBe(first[0]);
        (await StoredAsync(first[0]), await StoredAsync(second[0])).ShouldBe((false, true));
    }

    [Test]
    public async Task Put_WhenTheNameIsNotAFileName_ShouldBeRefused()
    {
        var preview = await OpenAsync("pg_names00001");
        var thai = Uri.EscapeDataString(new string('\u0E01', 90) + ".png");

        var refused = new List<(HttpStatusCode, string)>();
        foreach (var name in new[] { "shots/a.png", "shots%2Fa.png", "shots%5Ca.png", "a%01.png", "%20", "", thai })
        {
            refused.Add(await PutAsync(preview.UploadUrl, name, Png(100)));
        }
        var longName = await PutAsync(preview.UploadUrl, new string('a', 200) + ".png", Png(100));

        refused.Count.ShouldBe(7);
        refused.Distinct().ShouldHaveSingleItem().ShouldBe((HttpStatusCode.BadRequest, BAD_NAME));
        longName.Status.ShouldBe(HttpStatusCode.NoContent);
        (await KeysAsync(preview.Id)).Count.ShouldBe(1);
    }

    [Test]
    public async Task Put_WhenTheBodyIsNotAnImage_ShouldBeRefused()
    {
        var preview = await OpenAsync("pg_text000001");

        var answer = await PutAsync(preview.UploadUrl, "a.png", "<svg/>"u8.ToArray());

        answer.ShouldBe((HttpStatusCode.BadRequest, "The body is not a PNG, JPEG, WebP or GIF image"));
    }

    [Test]
    public async Task Put_WhenTheTokenIsForAnotherPreview_ShouldBeNotFound()
    {
        var mine = await OpenAsync("pg_token00001");
        var other = await OpenAsync("pg_token00002");
        var token = other.UploadUrl[(other.UploadUrl.LastIndexOf('/') + 1)..];
        var crossed = mine.UploadUrl[..(mine.UploadUrl.LastIndexOf('/') + 1)] + token;

        var answer = await PutAsync(crossed, "shots/a.png", Png(100));

        answer.ShouldBe((HttpStatusCode.NotFound, "Upload not found"));
        (await KeysAsync(mine.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenTheTokenOrTheOwnerNoLongerHolds_ShouldBeNotFound()
    {
        var pending = await OpenAsync("pg_pending001", TestUser.NewPending());
        var old = await OpenAsync("pg_old0000001");

        var unapproved = await PutAsync(pending.UploadUrl, "a.png", Png(100));
        Clock.Advance(TimeSpan.FromMinutes(60));
        var tokenExpired = await PutAsync(old.UploadUrl, "a.png", Png(100));

        unapproved.ShouldBe((HttpStatusCode.NotFound, "Upload not found"));
        tokenExpired.ShouldBe((HttpStatusCode.NotFound, "Upload not found"));
    }
}

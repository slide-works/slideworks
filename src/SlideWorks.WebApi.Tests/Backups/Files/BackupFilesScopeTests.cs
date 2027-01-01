using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// Which setups copy the uploaded files: only a folder or a database of their own.
[TestFixture]
public class BackupFilesScopeTests
{
    [Test]
    public async Task List_WhenFilesAreOnS3_ShouldNeverAskTheBucket()
    {
        using var s3 = new CountingBucket();
        var connection = $"serviceUrl={s3.Url};accessKey=made-up;secretKey=made-up-secret;forcePathStyle=true;bucket=example-uploads";
        using var host = new BackupHost(new Dictionary<string, string?> { [BlobStoreServices.S3_CONNECTION] = connection });
        // The bucket counts what reaches it.
        await host.Services.GetRequiredService<IBlobStore>().ExistsAsync("images/deck/one", CancellationToken.None);
        var asked = s3.Requests;
        asked.ShouldBeGreaterThan(0);

        var source = host.Services.GetService<IBackupFileSource>();
        var run = await host.RunAsync();

        source.ShouldBeNull();
        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        s3.Requests.ShouldBe(asked);
    }

    [TestCase(false, false)]
    [TestCase(true, true)]
    public void Source_WhenFilesAreInPostgres_ShouldBeThereOnlyForAnotherDatabase(bool another, bool copied)
    {
        var app = TestDb.Clone();
        var files = another ? TestDb.CreateEmpty() : app;
        try
        {
            using var host = new BackupHost(new Dictionary<string, string?>
            {
                ["SLIDEWORKS_DB_CONNECTION"] = app,
                [BlobStoreServices.DB_CONNECTION] = files,
            });

            var source = host.Services.GetService<IBackupFileSource>();

            (source is BackupFileSource).ShouldBe(copied);
        }
        finally
        {
            TestDb.Drop(app);
            if (another)
            {
                TestDb.Drop(files);
            }
        }
    }

    [Test]
    public void Source_WhenFilesAreInAFolder_ShouldBeThere()
    {
        using var host = new BackupHost();

        var source = host.Services.GetService<IBackupFileSource>();

        source.ShouldBeOfType<BackupFileSource>();
        source.Rules.Mode.ShouldBe(SlideWorksBackups.FilesMode);
    }

    // A bucket that is there and counts what it is asked. The startup check reads its ACL.
    private sealed class CountingBucket : IDisposable
    {
        private const string ACL = "<AccessControlPolicy><Owner><ID>owner</ID></Owner><AccessControlList/></AccessControlPolicy>";

        private readonly HttpListener _listener = new();
        private int _requests;

        public CountingBucket()
        {
            using var probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            var port = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            Url = $"http://127.0.0.1:{port}/";
            _listener.Prefixes.Add(Url);
            _listener.Start();
            _ = ServeAsync();
        }

        public string Url { get; }

        public int Requests => Volatile.Read(ref _requests);

        public void Dispose() => _listener.Close();

        private async Task ServeAsync()
        {
            while (_listener.IsListening)
            {
                HttpListenerContext context;
                try
                {
                    context = await _listener.GetContextAsync();
                }
                catch (Exception e) when (e is HttpListenerException or ObjectDisposedException)
                {
                    return;
                }

                Interlocked.Increment(ref _requests);
                context.Response.ContentType = "application/xml";
                await context.Response.OutputStream.WriteAsync(Encoding.UTF8.GetBytes(ACL));
                context.Response.Close();
            }
        }
    }
}

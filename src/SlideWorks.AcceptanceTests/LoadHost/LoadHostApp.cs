using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Npgsql;
using SlideWorks.WebApi;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.LoadHost;

// The app for a load run (docs/load.md): the production Program.cs and DI on a real Kestrel port, in the Production
// environment (so no per-command database logging), with its own database file and data folder in a fresh temporary
// folder, deleted when it stops. The one addition is the test sign-in scheme, so the seed can act as a person without
// Google, as AcceptanceApp does. It lives outside the SlideWorks.AcceptanceTests namespace so AcceptanceApp's shared app
// does not start alongside it.
//
// By default the database is a SQLite file and server previews are off. With postgres it is instead a database of its own on
// the test Postgres server (PostgresServer: SLIDEWORKS_TEST_POSTGRES, else a reused postgres:18 container), dropped when
// the app stops; serverPreviews turns SLIDEWORKS_SERVER_PREVIEWS on, which the app refuses without postgres.
public sealed class LoadHostApp : IDisposable
{
    public const int ADDRESSES = 8;

    private readonly string _folder;
    private readonly string? _database;
    private readonly WebApplicationFactory<ApiMarker> _factory;

    public LoadHostApp(int port, bool postgres = false, bool serverPreviews = false)
    {
        _folder = Directory.CreateTempSubdirectory("slide-works-load-").FullName;
        BaseUrl = $"http://127.0.0.1:{port}";
        _database = postgres ? TestDb.Clone() : null;
        _factory = new WebApplicationFactory<ApiMarker>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production");
            builder.ConfigureAppConfiguration((_, config) =>
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["SLIDEWORKS_DB_PATH"] = Path.Combine(_folder, "slide-works.db"),
                    [ImageStore.DATA_PATH_SETTING] = Path.Combine(_folder, "data"),
                    ["SLIDEWORKS_PUBLIC_URL"] = BaseUrl,
                    [IUserDirectory.ADMIN_EMAIL_SETTING] = TestUser.Ada.Email,
                    ["RenderTokens:Key"] = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)),
                }));
            if (_database != null || serverPreviews)
            {
                builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(OptionalSettings(serverPreviews)));
            }
            builder.ConfigureTestServices(TestAuthScheme.AddTo);
        });
        // Also on 127.0.0.2 to 127.0.0.ADDRESSES, the same app: a client on this machine has only its ephemeral port range
        // (4,096 ports on this WSL host) per destination address and port, so a run of thousands of voters spreads its hub
        // connections over these (the harness's --hub-urls).
        _factory.UseKestrel(options =>
        {
            for (var last = 1; last <= ADDRESSES; last++)
            {
                options.Listen(IPAddress.Parse($"127.0.0.{last}"), port);
            }
        });
        _factory.StartServer();
    }

    public string BaseUrl { get; }

    public IServiceProvider Services => _factory.Services;

    public void Dispose()
    {
        try
        {
            _factory.Dispose();
        }
        finally
        {
            Directory.Delete(_folder, recursive: true);
            if (_database != null)
            {
                TestDb.Drop(_database);
            }
        }
    }

    private Dictionary<string, string?> OptionalSettings(bool serverPreviews)
    {
        var settings = new Dictionary<string, string?>();
        if (_database != null)
        {
            // TestDb caps each test host's pool at 10; a load run gets Npgsql's default, as an install does.
            var connection = new NpgsqlConnectionStringBuilder(_database) { MaxPoolSize = 100 };
            settings[StorageSettings.DB_CONNECTION] = connection.ConnectionString;
        }
        if (serverPreviews)
        {
            settings[ServerPreviews.SETTING] = "true";
        }
        return settings;
    }
}

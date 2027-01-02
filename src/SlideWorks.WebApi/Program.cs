using System.Reflection;
using System.Text.Json.Serialization;
using Agoda.IoC.NetCore;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using Serilog;
using ShipLean.Backups.Cli;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Join;

// The restore commands come first: nothing else runs, and the host is never built.
if (args.Length > 0 && BackupCli.Handles(args[0]))
{
    return await RestoreCommands.RunAsync(args);
}

var builder = WebApplication.CreateBuilder(args);

// Serilog replaces the logger factory, so levels live under Serilog:MinimumLevel
// rather than Logging:LogLevel. The console sink keeps `docker logs` working;
// Seq is posted to directly only when SLIDEWORKS_SEQ_URL is set, so tests and local
// dev never reach for it. Configured from the service provider, not here, because
// WebApplicationFactory-based tests append their config overrides after this
// top-level code has run.
// preserveStaticLogger keeps each host's logger its own, so one test host being
// disposed can't close the static logger another is still writing through.
builder.Services.AddSerilog((services, logger) =>
{
    var configuration = services.GetRequiredService<IConfiguration>();
    logger.ReadFrom.Configuration(configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext()
        // After FromLogContext, which adds the request's path: a guest's download address is a credential (SW-569 C11).
        .Enrich.With(new DownloadTokenRedaction())
        .Enrich.WithProperty("Application", "slide-works")
        .WriteTo.Console();
    var seqUrl = configuration["SLIDEWORKS_SEQ_URL"];
    if (!string.IsNullOrWhiteSpace(seqUrl))
    {
        logger.WriteTo.Seq(seqUrl, apiKey: configuration["SLIDEWORKS_SEQ_API_KEY"]);
    }
}, preserveStaticLogger: true);

// Both contexts' options are registered; AppDbContext, the type every feature injects, resolves to the one
// SLIDEWORKS_DB_CONNECTION selects (C1). Settings are read at resolve time, not here, for the same reason as above.
builder.Services.AddDbContext<SqliteAppDbContext>((provider, options) =>
    options.UseSqlite(StorageSettings.SqliteConnectionString(provider.GetRequiredService<IConfiguration>())));
builder.Services.AddDbContext<PostgresAppDbContext>((provider, options) =>
    options.UseNpgsql(provider.GetRequiredService<IConfiguration>()[StorageSettings.DB_CONNECTION]));
builder.Services.AddScoped<AppDbContext>(provider => StorageSettings.UsesPostgres(provider.GetRequiredService<IConfiguration>())
    ? provider.GetRequiredService<PostgresAppDbContext>()
    : provider.GetRequiredService<SqliteAppDbContext>());
builder.Services.AutoWireAssembly([ApiMarker.Assembly], isMockMode: false,
    options => options.OnRegistrationContextException = ex => Console.Error.WriteLine(ex.ToString()));
// Framework registration: the AGENTS.md "no services.Add* in Program.cs" rule is
// about our own types. Tests swap in a FakeTimeProvider.
builder.Services.AddSingleton(TimeProvider.System);
// After Agoda.IoC, so its provider-selected registrations win (C8).
builder.Services.AddScaleOut();
// Built-in backups: the ShipLean.Backups package over this app's settings, run log, database and key folder.
builder.Services.AddSlideWorksBackups();
// Realtime: DeckHub, fed by IDeckEvents through DeckEventsRelay (Realtime/).
// The hub sends and reads enums as camelCase strings, as the MVC options below do (SW-4 P1).
builder.Services.AddSignalR(options =>
    {
        options.AddFilter<LiveUnavailableHubFilter>();
        options.AddFilter<HubCallAbort>();
    })
    .AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(System.Text.Json.JsonNamingPolicy.CamelCase, allowIntegerValues: false)));
builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(System.Text.Json.JsonNamingPolicy.CamelCase, allowIntegerValues: false)));
builder.Services.Configure<RouteOptions>(options => options.ConstraintMap[UiLanguageRouteConstraint.NAME] = typeof(UiLanguageRouteConstraint));
builder.Services.AddHttpContextAccessor();
// Authentication and MCP each live in their own setup file (Infrastructure/Setup/).
builder.Services.AddSlideWorksAuth();
builder.Services.AddSlideWorksMcp();
// Feature counts: the admin's switch over the ones AddSlideWorksMcp has just set up.
builder.AddSlideWorksUsage();
// Render tokens (L9): Core's RenderTokens with its key from configuration.
builder.Services.AddSlideWorksRendering();
// Server previews: the drawing seams, each following SLIDEWORKS_SERVER_PREVIEWS.
builder.Services.AddServerPreviews();
// The named HttpClient for translation model calls and health checks (SW-943 K7).
builder.Services.AddTranslationModelsClient();
// Metrics export (SW-943 D15): OTLP only when SLIDEWORKS_OTLP_ENDPOINT is set.
builder.Services.AddSlideWorksTelemetry();

var app = builder.Build();

// Fail at startup, not on the first link, when SLIDEWORKS_PUBLIC_URL is missing outside Development.
app.Services.GetRequiredService<IPublicUrls>();
// The same for the render token key (RenderTokens:Key).
app.Services.GetRequiredService<IRenderTokens>();
// The same for the translation models (Translation:Models, D19).
app.Services.GetRequiredService<TranslationModelCatalogue>();
// The same for the caption cleanup options (Captions:Cleanup).
app.Services.GetRequiredService<CleanupSettings>();
// The same for translating the line still being spoken (Captions:PartialTranslation).
app.Services.GetRequiredService<PartialTranslationSettings>();
// The same for proxy sign-in (SLIDEWORKS_AUTH_PROXY_*).
app.Services.GetRequiredService<ProxySignInSettings>();

// Before the migrations, so a bad SLIDEWORKS_TRUSTED_PROXIES entry stops startup without touching the database. Read from
// app.Configuration, which holds every override by now.
var trustedProxies = TrustedProxiesSetup.Parse(app.Configuration[TrustedProxiesSetup.CONFIG_KEY]);

// Refuse a bad combination of settings before anything is written (C1).
await StartupChecks.RunAsync(app.Services);

// Every instance migrates at startup. On Postgres, instances starting together queue behind one advisory lock
// (DatabaseMigrator); SLIDEWORKS_DB_MIGRATE=false skips this.
if (StorageSettings.MigratesAtStartup(app.Configuration))
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<DatabaseMigrator>().MigrateAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>());
}
// The startup load of the OpenRouter models (SW-1261), before any hosted service and so before the first health poll.
await app.Services.GetRequiredService<DatabaseMigrator>().LoadHostedModelsAsync(app.Services, app.Configuration);

// First, so plain-header proxy mode reads the raw peer before X-Forwarded-For runs (SLIDEWORKS_TRUSTED_PROXIES).
app.UseProxyPeerCapture();
// Then forwarded headers, so the rate limits see the client's address behind a trusted proxy (opt-in).
app.UseSlideWorksTrustedProxies(trustedProxies);

// Then the body limit for /mcp and /api, before anything reads a body.
app.UseSlideWorksRequestLimits();

// SPA assets ship inside wwwroot (built there by src/SlideWorks.Client). Static files
// come before authentication: a request for a file matches no endpoint, so a fallback
// "must be signed in" policy would otherwise refuse the anonymous player its bundle.
// The shell is public, the data it fetches is not.
app.UseStaticFiles();

app.UseSlideWorksAuth();

// The Docker build stamps the commit into the informational version
// (-p:SourceRevisionId=$SOURCE_COMMIT, "1.0.0+<sha>"), so /health names the
// running build rather than a static 1.0.0 every image shares.
var version = ApiMarker.Assembly
    .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "unknown";
app.MapGet("/health", () => Results.Ok(new { status = "ok", version })).AllowAnonymous();
app.MapControllers();
app.MapSlideWorksMcp();
// Live updates for decks and the audience: WebSockets, then Server-Sent Events, then long polling for guests on networks
// that block the first (D7); see Realtime/DeckHub.cs.
app.MapHub<DeckHub>(DeckHub.PATH, options => options.Transports =
    HttpTransportType.WebSockets | HttpTransportType.ServerSentEvents | HttpTransportType.LongPolling);
// Unknown routes fall back to the SPA for client-side routing, except under
// /api and /hubs, which must keep returning 404 rather than the SPA shell. The shell
// is anonymous: the player (/d/:id/:slug) opens for viewers who never sign in.
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallback("/hubs/{**path}", () => Results.NotFound());
// An unknown first segment before api ("/xx/api/...", C10) is a 404 too; the matching prefixed routes are more specific.
// Anonymous, so a guest gets the same 404 as anyone.
app.MapFallback("{segment}/api/{**path}", () => Results.NotFound()).AllowAnonymous();
// The directory sync's SCIM endpoints answer only on their own loopback port (C2, DirectoryListener). Here they are a
// 404 for anyone, not the SPA shell, whether that port is set or not.
app.MapFallback("/scim", () => Results.NotFound()).AllowAnonymous();
app.MapFallback("/scim/{**path}", () => Results.NotFound()).AllowAnonymous();
app.MapGet("/d/{id}/{slug?}", (string id, SlideWorks.WebApi.Features.Render.PlayerPageHtml page) => page.ServeAsync(id)).AllowAnonymous();
app.MapGet("/{lang:uiLanguage}/d/{id}/{slug?}", (string id, SlideWorks.WebApi.Features.Render.PlayerPageHtml page) => page.ServeAsync(id)).AllowAnonymous();
app.MapFallbackToFile("index.html").AllowAnonymous();

await app.RunAsync();
return 0;

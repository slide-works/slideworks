using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// The base of the settings and write tests (SW-943 A1): Ada is the admin, both test models cover the same eight
// languages, and the fixture shares one database, so each test names language pairs of its own. The response view comes
// from the view service, so these tests read what was stored through IEngineSettings and the rows, never the view.
public abstract class TranslationSettingsFixture : ApiTestFixture
{
    protected const string BASE = "/api/admin/translations";

    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>(TranslationTestModels.Config());
            string[] languages = ["en", "th", "ja", "de", "fr", "es", "pt", "ko"];
            for (var model = 0; model < 2; model++)
            {
                for (var index = 0; index < languages.Length; index++)
                {
                    config[$"Translation:Models:{model}:Languages:{index}"] = languages[index];
                }
            }
            return config;
        }
    }

    protected Task<HttpResponseMessage> PutDefaultAsync(string? modelId, HttpClient? client = null)
        => (client ?? Client).PutAsJsonAsync($"{BASE}/default", new { modelId });

    protected Task<HttpResponseMessage> PostPairAsync(string? a, string? b, string? modelId, HttpClient? client = null)
        => (client ?? Client).PostAsJsonAsync($"{BASE}/pairs", new { a, b, modelId });

    protected Task<HttpResponseMessage> PutPairAsync(string a, string b, string? modelId, HttpClient? client = null)
        => (client ?? Client).PutAsJsonAsync($"{BASE}/pairs/{a}/{b}", new { modelId });

    protected Task<HttpResponseMessage> DeletePairAsync(string a, string b, HttpClient? client = null)
        => (client ?? Client).DeleteAsync($"{BASE}/pairs/{a}/{b}");

    protected Task<EngineSettingsSnapshot> CurrentAsync() => CurrentAsync(Factory);

    protected static Task<EngineSettingsSnapshot> CurrentAsync(WebApplicationFactory<ApiMarker> factory)
        => factory.Services.GetRequiredService<IEngineSettings>().CurrentAsync(CancellationToken.None);

    protected async Task<IReadOnlyList<TranslationPairOverrideRow>> RowsAsync(string a, string b)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationPairOverrides.AsNoTracking().Where(row => row.LangA == a && row.LangB == b).ToListAsync();
    }

    protected async Task<IReadOnlyList<TranslationEngineSettingsRow>> SettingsRowsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationEngineSettings.AsNoTracking().ToListAsync();
    }

    protected async Task<Guid> AdaIdAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.Where(user => user.Email == TestUser.Ada.Email).Select(user => user.Id).SingleAsync();
    }

    protected static async Task<string?> ErrorAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<ErrorDto>())?.Error;
}

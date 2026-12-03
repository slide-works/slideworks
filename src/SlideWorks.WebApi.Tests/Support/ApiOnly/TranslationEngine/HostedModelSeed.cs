using System.Net.Http.Json;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Adds and removes OpenRouter models through the admin routes, as Ada does (SW-1261 C4), so a test sees what a person sees.
// Each answers the refreshed view's JSON and throws on any refusal. HostedModelRowSeed is the one seed that writes rows.
public static class HostedModelSeed
{
    private const string BASE = "/api/admin/translations/models";

    public static async Task<JsonElement> AddAsync(
        HttpClient admin,
        string remoteModel,
        string displayName,
        string[] languages,
        int timeoutMs = 3000,
        int parallel = 8,
        bool denyDataCollection = true,
        bool reasoningOff = true)
    {
        using var response = await admin.PostAsJsonAsync(BASE, new { remoteModel, displayName, languages, timeoutMs, parallel, denyDataCollection, reasoningOff });
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public static async Task<JsonElement> RemoveAsync(HttpClient admin, string id)
    {
        using var response = await admin.DeleteAsync($"{BASE}/{id}");
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}

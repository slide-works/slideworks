using System.Net.Http.Headers;
using System.Text.Json;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

// Asks OpenRouter whether a model name is on its list (SW-1261 C4 checks 11 and 12): GET MODELS_URL with the Bearer key on
// the openrouter client, cancelled after 5 s on TimeProvider. The id is compared ordinally against data[].id. The key goes
// only in the Authorization header.
[RegisterSingleton]
public sealed class OpenRouterModelCheck(IHttpClientFactory clients, OpenRouterSettings settings, TimeProvider time)
{
    public static readonly TimeSpan TIMEOUT = TimeSpan.FromSeconds(5);

    // True when the model is listed. Throws OpenRouterUnavailableException when OpenRouter didn't answer usably, and
    // OperationCanceledException when the caller cancelled.
    public async Task<bool> ExistsAsync(string remoteModel, CancellationToken cancellationToken)
    {
        using var timeout = new CancellationTokenSource(TIMEOUT, time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, OpenRouterApi.MODELS_URL);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.ApiKey);
            using var response = await clients.CreateClient(OpenRouterHttp.CLIENT_NAME).SendAsync(request, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                throw new OpenRouterUnavailableException($"OpenRouter answered {(int)response.StatusCode} to the model list.");
            }
            await using var body = await response.Content.ReadAsStreamAsync(linked.Token);
            using var document = await JsonDocument.ParseAsync(body, cancellationToken: linked.Token);
            return ListsModel(document.RootElement, remoteModel);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new OpenRouterUnavailableException("OpenRouter didn't answer the model list in time.");
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or IOException)
        {
            throw new OpenRouterUnavailableException("OpenRouter's model list couldn't be read.", error);
        }
    }

    private static bool ListsModel(JsonElement root, string remoteModel)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
        {
            throw new OpenRouterUnavailableException("OpenRouter's model list has no data array.");
        }
        var listed = false;
        foreach (var entry in data.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.Object || !entry.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String)
            {
                throw new OpenRouterUnavailableException("OpenRouter's model list has an entry without an id.");
            }
            listed |= string.Equals(id.GetString(), remoteModel, StringComparison.Ordinal);
        }
        return listed;
    }
}

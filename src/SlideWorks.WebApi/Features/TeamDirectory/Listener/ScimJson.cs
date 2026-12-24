using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// How the listener reads and writes bodies: camelCase, attribute names read in any case, nulls left out.
public static class ScimJson
{
    public const string MEDIA_TYPE = "application/scim+json";

    private static readonly JsonSerializerOptions OPTIONS = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    // The body as T, or a 400. A property the body leaves out arrives as null or zero, so check what you need.
    public static async Task<T> ReadAsync<T>(Stream body, CancellationToken cancellationToken)
    {
        try
        {
            if (await JsonSerializer.DeserializeAsync<T>(body, OPTIONS, cancellationToken) is { } value)
            {
                return value;
            }
        }
        catch (JsonException)
        {
            // Refused below. The serializer's message can quote the body, so it goes nowhere.
        }
        throw new ScimException(StatusCodes.Status400BadRequest, "The body isn't the JSON this request takes.", "invalidSyntax");
    }

    public static Task WriteAsync<T>(HttpResponse response, T value, int status = StatusCodes.Status200OK)
    {
        response.StatusCode = status;
        return response.WriteAsJsonAsync(value, OPTIONS, MEDIA_TYPE);
    }

    public static Task WriteErrorAsync(HttpResponse response, int status, string detail, string? scimType = null)
        => WriteAsync(response, ScimError.From(status, detail, scimType), status);
}

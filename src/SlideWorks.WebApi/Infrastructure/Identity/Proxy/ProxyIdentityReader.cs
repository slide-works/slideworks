using System.Text;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.IdentityModel.Tokens;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

[RegisterSingleton(For = typeof(IProxyIdentityReader))]
public sealed class ProxyIdentityReader(
    ProxySignInSettings settings,
    IProxyTokenVerifier verifier,
    IProxyKeySource keySource,
    IProxyHeaderReader headerReader) : IProxyIdentityReader
{
    private const string BearerPrefix = "Bearer ";

    public Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (ProxySignInPaths.IsSkipped(request.Path))
        {
            return Task.FromResult<ProxyIdentity?>(null);
        }
        return settings.Mode switch
        {
            ProxySignInMode.Token => ReadTokenAsync(request, cancellationToken),
            ProxySignInMode.Header => headerReader.ReadAsync(request, cancellationToken),
            _ => Task.FromResult<ProxyIdentity?>(null),
        };
    }

    private async Task<ProxyIdentity?> ReadTokenAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (settings.TokenHeader is not { } headerName || OneHeaderValue(request, headerName) is not { } value)
        {
            return null;
        }
        var token = value.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase)
            ? value[BearerPrefix.Length..].Trim()
            : value;
        if (token.Length == 0)
        {
            return null;
        }
        var keys = await keySource.GetAsync(KeyId(token), cancellationToken);
        if (keys is null)
        {
            return null;
        }
        return await verifier.VerifyAsync(token, keys, cancellationToken);
    }

    private static string? OneHeaderValue(HttpRequest request, string headerName)
    {
        if (request.Headers.TryGetValue(headerName, out var values) && values.Count == 1 && values[0]?.Trim() is { Length: > 0 } value)
        {
            return value;
        }
        return null;
    }

    private static string? KeyId(string token)
    {
        var dot = token.IndexOf('.');
        if (dot <= 0)
        {
            return null;
        }
        try
        {
            var json = Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(token[..dot]));
            using var doc = JsonDocument.Parse(json);
            return doc.RootElement.TryGetProperty("kid", out var kid) && kid.ValueKind == JsonValueKind.String
                ? kid.GetString()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
        catch (FormatException)
        {
            return null;
        }
    }
}
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

// Stands in for a proxy issuer's JWKS (and optional discovery) at the HTTP boundary for ProxyKeySource tests.
public sealed class TestProxySigningKeys : HttpMessageHandler
{
    public const string Issuer = "https://127.0.0.1/identity";

    public const string JwksUrl = "https://127.0.0.1/jwks";

    private static readonly string DiscoveryUrl = $"{Issuer}/.well-known/openid-configuration";

    private readonly RSA _key = RSA.Create(2048);

    private readonly Queue<IReadOnlyList<string>> _jwksBatches = new();

    private IReadOnlyList<string> _defaultKids = ["proxy-key-1"];

    private bool _failJwks;

    public int DiscoveryRequestCount { get; private set; }

    public int JwksRequestCount { get; private set; }

    public void SetDefaultKids(params string[] kids) => _defaultKids = kids;

    public void EnqueueJwksBatches(params string[][] batches)
    {
        foreach (var batch in batches)
        {
            _jwksBatches.Enqueue(batch);
        }
    }

    public void FailJwks() => _failJwks = true;

    public string MintToken(string kid, DateTime issuedAt)
    {
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = "slide-works",
            IssuedAt = issuedAt,
            NotBefore = issuedAt,
            Expires = issuedAt.AddHours(1),
            Claims = new Dictionary<string, object> { ["sub"] = "journey-subject" },
            SigningCredentials = new SigningCredentials(new RsaSecurityKey(_key) { KeyId = kid }, SecurityAlgorithms.RsaSha256),
        };
        return new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descriptor);
    }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.GetLeftPart(UriPartial.Path);
        if (request.Method == HttpMethod.Get && url == DiscoveryUrl)
        {
            DiscoveryRequestCount++;
            return Task.FromResult(Json(new Dictionary<string, object>
            {
                ["issuer"] = Issuer,
                ["jwks_uri"] = JwksUrl,
            }));
        }
        if (request.Method == HttpMethod.Get && url == JwksUrl)
        {
            JwksRequestCount++;
            if (_failJwks)
            {
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
            }
            var kids = _jwksBatches.Count > 0 ? _jwksBatches.Dequeue() : _defaultKids;
            return Task.FromResult(Json(JwksBody(kids)));
        }
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _key.Dispose();
        }
        base.Dispose(disposing);
    }

    private object JwksBody(IReadOnlyList<string> kids)
    {
        var parameters = _key.ExportParameters(includePrivateParameters: false);
        return new
        {
            keys = kids.Select(kid => new
            {
                kty = "RSA",
                use = "sig",
                alg = SecurityAlgorithms.RsaSha256,
                kid,
                n = Base64UrlEncoder.Encode(parameters.Modulus),
                e = Base64UrlEncoder.Encode(parameters.Exponent),
            }).ToArray(),
        };
    }

    private static HttpResponseMessage Json<T>(T body) => new(HttpStatusCode.OK) { Content = JsonContent.Create(body) };
}
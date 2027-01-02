using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Net.Http.Headers;
using SlideWorks.WebApi.Features.Join;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A guest's browser for the file routes: its own cookie jar, which keeps no expiry, so a test decides what is still there
// while the fake clock moves.
public sealed class GuestPhone : IDisposable
{
    private readonly HttpClient _http;

    public GuestPhone(WebApplicationFactory<ApiMarker> factory, string publicUrl = TestAppFactory.PUBLIC_URL)
    {
        _http = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false,
            BaseAddress = new Uri(publicUrl),
        });
        _http.DefaultRequestHeaders.Add("Origin", publicUrl);
    }

    public IDictionary<string, string> Cookies { get; } = new Dictionary<string, string>();

    // The Set-Cookie headers of the last answer.
    public IReadOnlyList<SetCookieHeaderValue> Set { get; private set; } = [];

    public string GuestId => Cookies[GuestCookie.NAME];

    // Twelve hours on, sw_guest is gone and only what lives longer is left.
    public void ForgetGuestId() => Cookies.Remove(GuestCookie.NAME);

    public async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, Action<HttpRequestMessage>? change = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (Cookies.Count > 0)
        {
            request.Headers.Add("Cookie", string.Join("; ", Cookies.Select(cookie => $"{cookie.Key}={cookie.Value}")));
        }
        change?.Invoke(request);
        var response = await _http.SendAsync(request);
        Set = response.Headers.TryGetValues("Set-Cookie", out var values) ? [.. SetCookieHeaderValue.ParseList([.. values])] : [];
        foreach (var cookie in Set)
        {
            Cookies[cookie.Name.ToString()] = cookie.Value.ToString();
        }
        return response;
    }

    public Task<HttpResponseMessage> GetAsync(string path) => SendAsync(HttpMethod.Get, path);

    // The page's first read: a new guest id when it has none.
    public async Task OpenAsync(string code, string prefix = "")
        => (await GetAsync($"{prefix}/api/join/{code}")).EnsureSuccessStatusCode().Dispose();

    // The names on the list, and its until.
    public async Task<(IReadOnlyList<string> Names, string? Until)> ListAsync(string code, string prefix = "")
    {
        var list = await GetAsync($"{prefix}/api/join/{code}/files").OkAsync();
        return ([.. list.GetProperty("files").EnumerateArray().Select(file => file.Text("name"))], list.GetProperty("until").GetString());
    }

    public Task<HttpResponseMessage> ContentAsync(string code, string file) => GetAsync($"/api/join/{code}/files/{file}/content");

    public Task<HttpResponseMessage> LinkAsync(string code, string file) => SendAsync(HttpMethod.Post, $"/api/join/{code}/files/{file}/link");

    public async Task<string> LinkUrlAsync(string code, string file) => (await LinkAsync(code, file).OkAsync()).Text("url");

    public async Task<string> TextAsync(string path)
    {
        using var response = await GetAsync(path);
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.ShouldBeTrue($"{(int)response.StatusCode} {body}");
        return body;
    }

    public void Dispose() => _http.Dispose();
}

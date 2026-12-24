using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Files;

// Pages and files made through the public routes. Every test uses short names of its own, as a fixture's database is shared.
public abstract class PageFileTestBase : ApiTestFixture
{
    protected static string Short() => $"f{Guid.NewGuid():N}"[..20];

    protected static async Task<HttpResponseMessage> PostFileAsync(HttpClient client, string name, HttpContent content)
        => await client.PostAsync($"/api/page-files?name={Uri.EscapeDataString(name)}", content);

    protected static async Task<JsonElement> UploadAsync(HttpClient client, string name, string text = "print('hi')")
    {
        using var response = await PostFileAsync(client, name, new ByteArrayContent(Encoding.UTF8.GetBytes(text)));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    protected static async Task<string> UploadIdAsync(HttpClient client, string name, string text = "print('hi')")
        => (await UploadAsync(client, name, text)).GetProperty("id").GetString()!;

    protected static object Form(string shortName, string[]? files = null, long? revision = null, string text = "Run it.")
        => new { name = "Files page", shortName, purpose = "A page with files", text, revision, files };

    protected static async Task<JsonElement> CreatePageAsync(HttpClient client, params string[] files)
    {
        using var response = await client.PostAsJsonAsync("/api/pages", Form(Short(), files));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    protected static async Task<HttpResponseMessage> SaveAsync(HttpClient client, JsonElement page, string[]? files, long? revision = null, string text = "Run it.")
        => await client.PutAsJsonAsync(
            $"/api/pages/{Id(page)}",
            Form(page.GetProperty("shortName").GetString()!, files, revision ?? page.GetProperty("revision").GetInt64(), text));

    protected static async Task<JsonElement> GetPageAsync(HttpClient client, JsonElement page)
        => await client.GetFromJsonAsync<JsonElement>($"/api/pages/{Id(page)}");

    protected static async Task SetVisibilityAsync(HttpClient client, JsonElement page, string visibility)
    {
        using var response = await client.PutAsJsonAsync($"/api/pages/{Id(page)}/sharing", new { level = visibility, people = Array.Empty<object>(), confirm = true });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    protected static string Id(JsonElement view) => view.GetProperty("id").GetString()!;

    protected static string[] FileIds(JsonElement page) => [.. page.GetProperty("files").EnumerateArray().Select(Id)];

    // The whole body of a refusal, compared as values so the server's escaping doesn't matter.
    protected static async Task ShouldSayAsync(HttpResponseMessage response, string error, string message)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.EnumerateObject().Select(p => $"{p.Name}={p.Value.GetString()}").ShouldBe([$"error={error}", "field=files", $"message={message}"]);
    }

    protected static async Task<HttpStatusCode> ContentStatusAsync(HttpClient client, string fileId)
    {
        using var response = await client.GetAsync($"/api/page-files/{fileId}/content");
        return response.StatusCode;
    }

    // Runs the service as F2's tools will: no route starts a download or a token upload.
    protected async Task<T> WithFilesAsync<T>(TestUser user, Func<IPageFiles, ICurrentActor, Task<T>> action)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var person = await db.Users.AsNoTracking().Where(u => u.Email == user.Email).Select(u => u.Id).SingleAsync();
        var actor = new PrincipalActor(new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(SlideWorksClaims.PRESENTER_ID, person.ToString()),
            new Claim(SlideWorksClaims.EMAIL, user.Email),
            new Claim(SlideWorksClaims.ACTOR_KIND, nameof(ActorKind.Agent)),
            new Claim(SlideWorksClaims.AGENT_CLIENT_NAME, "Claude"),
        ])));
        return await action(scope.ServiceProvider.GetRequiredService<IPageFiles>(), actor);
    }

    // The path of the address a started upload or download answered.
    protected static string PathOf(PageFileLink link) => new Uri(link.Url).PathAndQuery;
}

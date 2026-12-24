using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// A host with a team directory, called as the sync tool calls it. Each test makes its own groups under new external ids.
public abstract class GroupsFixture : ApiTestFixture
{
    private ScimClient? _scim;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected ScimClient Scim => _scim ??= new ScimClient(Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value);

    [OneTimeTearDown]
    public void DisposeScim() => _scim?.Dispose();

    protected static string NewExternalId() => $"dir-{Guid.NewGuid():N}";

    protected static object Body(string? externalId, string name, params string[] emails)
        => new { externalId, displayName = name, members = emails.Select(email => new { value = email }).ToArray() };

    protected static object Patch(params object[] operations)
        => new { schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:PatchOp" }, Operations = operations };

    protected async Task<JsonElement> CreateAsync(string name, params string[] emails)
    {
        using var response = await Scim.PostAsync("Groups", Body(NewExternalId(), name, emails));
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return await ScimClient.ReadAsync(response);
    }

    protected async Task<JsonElement> ReadGroupAsync(string id)
    {
        using var response = await Scim.GetAsync($"Groups/{id}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await ScimClient.ReadAsync(response);
    }

    protected static string Id(JsonElement group) => group.GetProperty("id").GetString()!;

    protected static string ExternalId(JsonElement group) => group.GetProperty("externalId").GetString()!;

    protected static string Name(JsonElement group) => group.GetProperty("displayName").GetString()!;

    protected static string LastModified(JsonElement group) => group.GetProperty("meta").GetProperty("lastModified").GetString()!;

    protected static List<string> Members(JsonElement group)
        => [.. group.GetProperty("members").EnumerateArray().Select(member => member.GetProperty("value").GetString()!)];

    // The answer is that SCIM error, and its detail never quotes an address.
    protected static async Task ShouldRefuseAsync(HttpResponseMessage response, HttpStatusCode status, string? scimType)
    {
        response.StatusCode.ShouldBe(status, await response.Content.ReadAsStringAsync());
        var error = await ScimClient.ReadAsync(response);
        error.GetProperty("detail").GetString()!.ShouldNotContain("@");
        (error.TryGetProperty("scimType", out var type) ? type.GetString() : null).ShouldBe(scimType);
    }

    protected async Task<HttpStatusCode> PlayAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }
}

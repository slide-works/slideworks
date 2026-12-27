using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Users;

// The directory's calls to /Users and an admin's calls about the same people, over a host with the listener on.
public static class ScimUsersCalls
{
    public static ScimClient Scim(IServiceProvider services) => new(services.GetRequiredService<DirectorySettings>().Port!.Value);

    public static string NewEmail() => $"dir-{Guid.NewGuid():N}@team.example";

    public static object Replace(string path, object value) => new { Operations = new[] { new { op = "replace", path, value } } };

    public static async Task<string> CreateAsync(this ScimClient scim, string email, string? displayName = "Robin Vale", bool? active = null)
    {
        using var response = await scim.PostAsync("Users", new { userName = email, displayName, active });
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await ScimClient.ReadAsync(response)).GetProperty("id").GetString()!;
    }

    public static async Task<JsonElement> UserAsync(this ScimClient scim, string id)
    {
        using var response = await scim.GetAsync($"Users/{id}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await ScimClient.ReadAsync(response);
    }

    // Returns the answer's active.
    public static async Task<bool> SetActiveAsync(this ScimClient scim, string id, object active)
    {
        using var response = await scim.PatchAsync($"Users/{id}", Replace("active", active));
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await ScimClient.ReadAsync(response)).GetProperty("active").GetBoolean();
    }

    // Looks through every page of the list.
    public static async Task<JsonElement> AdminRowAsync(HttpClient ada, string id)
    {
        var rows = new List<JsonElement>();
        JsonElement view;
        var page = 0;
        do
        {
            view = await ada.GetFromJsonAsync<JsonElement>($"/api/admin/users?page={++page}");
            rows.AddRange(view.GetProperty("users").EnumerateArray());
        }
        while (page * view.GetProperty("pageSize").GetInt32() < view.GetProperty("total").GetInt32());
        return rows.Single(u => u.GetProperty("id").GetString() == id);
    }

    public static async Task AdminDoesAsync(HttpClient ada, string id, string action)
    {
        using var response = await ada.PostAsync($"/api/admin/users/{id}/{action}", content: null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}

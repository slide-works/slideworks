using System.Net;
using System.Net.Http.Json;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.WebApi.Tests.TeamDirectory.Users.ScimUsersCalls;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Users;

// /Users (C4) as the directory reads and writes it: what each call answers and what it stores.
[TestFixture]
public class ScimUserTests : ApiTestFixture
{
    private ScimClient _scim = null!;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override TestUser SignedInAs => TestUser.Ada;

    [OneTimeSetUp]
    public void OpenScim() => _scim = Scim(Factory.Services);

    [OneTimeTearDown]
    public void CloseScim() => _scim.Dispose();

    [Test]
    public async Task Post_WhenTheEmailIsNew_ShouldCreateAnApprovedPerson()
    {
        var email = NewEmail();

        using var response = await _scim.PostAsync("Users", new { userName = email.ToUpperInvariant(), displayName = " Robin Vale " });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        response.Content.Headers.ContentType!.MediaType.ShouldBe(ScimClient.MEDIA_TYPE);
        var user = await ScimClient.ReadAsync(response);
        var id = user.GetProperty("id").GetString()!;
        user.GetProperty("schemas")[0].GetString().ShouldBe("urn:ietf:params:scim:schemas:core:2.0:User");
        user.GetProperty("userName").GetString().ShouldBe(email);
        user.GetProperty("emails")[0].GetProperty("value").GetString().ShouldBe(email);
        user.GetProperty("displayName").GetString().ShouldBe("Robin Vale");
        user.GetProperty("active").GetBoolean().ShouldBeTrue();
        var meta = user.GetProperty("meta");
        meta.GetProperty("resourceType").GetString().ShouldBe("User");
        meta.GetProperty("created").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow(), TimeSpan.FromMilliseconds(1));
        meta.GetProperty("lastModified").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow(), TimeSpan.FromMilliseconds(1));
        var location = response.Headers.Location!.ToString();
        location.ShouldEndWith($"/scim/v2/Users/{id}");
        meta.GetProperty("location").GetString().ShouldBe(location);
        (await _scim.UserAsync(id)).GetProperty("userName").GetString().ShouldBe(email);
        var row = await AdminRowAsync(Client, id);
        row.GetProperty("access").GetString().ShouldBe("approved");
        row.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("prefix")]
    public async Task CreateUser_WhenDisplayNameIsMissingOrThePrefix_ShouldNameFromTheEmail(string? sent)
    {
        var prefix = $"robin.vale.{Guid.NewGuid():N}";
        var email = $"{prefix}@team.example";

        var id = await _scim.CreateAsync(email, displayName: sent == "prefix" ? prefix : sent);

        var name = (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldNotBeNull();
        name.ShouldStartWith("Robin Vale ");
    }

    [Test]
    public async Task ReplaceUser_WhenDisplayNameIsAHandle_ShouldStoreTheReadableName()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email);

        using var response = await _scim.PutAsync($"Users/{id}", new { userName = email, displayName = "robin.ames" });

        (await ScimClient.ReadAsync(response)).GetProperty("displayName").GetString().ShouldBe("Robin Ames");
    }

    [Test]
    public async Task Post_WhenTheEmailIsKnownInAnotherCase_ShouldRefuseAndKeepThePerson()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email, "First Name");

        using var response = await _scim.PostAsync("Users", new { userName = email.ToUpperInvariant(), displayName = "Second Name" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var error = await ScimClient.ReadAsync(response);
        error.GetProperty("scimType").GetString().ShouldBe("uniqueness");
        error.GetRawText().ShouldNotContain(email, Case.Insensitive);
        (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldBe("First Name");
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("robin")]
    [TestCase("Robin Vale <robin@team.example>")]
    [TestCase("ro\u0000bin@team.example")]
    public async Task Post_WhenUserNameIsNotAnEmail_ShouldRefuse(string? userName)
    {
        using var response = await _scim.PostAsync("Users", new { userName });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ScimClient.ReadAsync(response)).GetProperty("scimType").GetString().ShouldBe("invalidValue");
    }

    [Test]
    public async Task Post_WhenTheEmailsDiffer_ShouldRefuseAndCreateNobody()
    {
        var email = NewEmail();

        using var response = await _scim.PostAsync("Users", new { userName = email, emails = new[] { new { value = NewEmail() } } });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await _scim.CreateAsync(email);
    }

    [Test]
    public async Task Post_WhenInactive_ShouldStartTurnedOffByTheDirectory()
    {
        var id = await _scim.CreateAsync(NewEmail(), active: false);

        (await AdminRowAsync(Client, id)).GetProperty("access").GetString().ShouldBe("rejected");
        (await _scim.SetActiveAsync(id, true)).ShouldBeTrue();
    }

    [Test]
    public async Task List_WhenFilteredByUserName_ShouldFindThePersonInAnyCase()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email);
        await _scim.CreateAsync(NewEmail());

        using var found = await _scim.GetAsync($"Users?filter={Uri.EscapeDataString($"userName eq \"{email.ToUpperInvariant()}\"")}");
        using var all = await _scim.GetAsync("Users");
        using var second = await _scim.GetAsync("Users?startIndex=2&count=1");

        var list = await ScimClient.ReadAsync(found);
        list.GetProperty("totalResults").GetInt32().ShouldBe(1);
        list.GetProperty("Resources")[0].GetProperty("id").GetString().ShouldBe(id);
        var everyone = await ScimClient.ReadAsync(all);
        var ids = everyone.GetProperty("Resources").EnumerateArray().Select(u => u.GetProperty("id").GetString()).ToList();
        ids.Count.ShouldBeGreaterThanOrEqualTo(2);
        var page = await ScimClient.ReadAsync(second);
        page.GetProperty("totalResults").GetInt32().ShouldBe(everyone.GetProperty("totalResults").GetInt32());
        page.GetProperty("Resources")[0].GetProperty("id").GetString().ShouldBe(ids[1]);
    }

    [TestCase("Users/not-an-id")]
    [TestCase("Users/6f9619ff-8b86-d011-b42d-00c04fc964ff")]
    public async Task Get_WhenNobodyHasTheId_ShouldBeNotFound(string path)
    {
        using var response = await _scim.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delete_WhenCalled_ShouldBeNotAllowed()
    {
        var id = await _scim.CreateAsync(NewEmail());

        using var response = await _scim.DeleteAsync($"Users/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.MethodNotAllowed);
        (await ScimClient.ReadAsync(response)).GetProperty("status").GetString().ShouldBe("405");
        (await _scim.UserAsync(id)).GetProperty("active").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Put_WhenThePersonSetTheirOwnName_ShouldKeepIt()
    {
        var person = TestUser.NewApproved();
        using var client = ClientFor(person);
        using var saved = await client.PutAsJsonAsync("/api/me/profile", new { name = "My Own Name", colour = "teal" });
        saved.StatusCode.ShouldBe(HttpStatusCode.OK, await saved.Content.ReadAsStringAsync());
        var id = await IdOfAsync(person.Email);

        using var response = await _scim.PutAsync($"Users/{id}", new { userName = person.Email, displayName = "Directory Name", active = true });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ScimClient.ReadAsync(response)).GetProperty("displayName").GetString().ShouldBe("My Own Name");
    }

    [Test]
    public async Task Put_WhenThePersonNeverSetAName_ShouldTakeTheDirectorys()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email, "Old Name");

        using var response = await _scim.PutAsync($"Users/{id}", new { userName = email.ToUpperInvariant(), displayName = "New Name" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldBe("New Name");
    }

    [Test]
    public async Task Change_WhenUserNameDiffers_ShouldRefuseAndWriteNothing()
    {
        var id = await _scim.CreateAsync(NewEmail(), "Old Name");

        using var put = await _scim.PutAsync($"Users/{id}", new { userName = NewEmail(), displayName = "New Name", active = false });
        using var patch = await _scim.PatchAsync($"Users/{id}", Replace("userName", NewEmail()));

        foreach (var response in new[] { put, patch })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ScimClient.ReadAsync(response)).GetProperty("scimType").GetString().ShouldBe("mutability");
        }
        var user = await _scim.UserAsync(id);
        user.GetProperty("displayName").GetString().ShouldBe("Old Name");
        user.GetProperty("active").GetBoolean().ShouldBeTrue();
    }

    // Some identity providers send the boolean as a string, and the operation with a capital.
    [Test]
    public async Task Patch_WhenActiveIsAString_ShouldReadIt()
    {
        var id = await _scim.CreateAsync(NewEmail());

        using var off = await _scim.PatchAsync($"Users/{id}", new { Operations = new[] { new { op = "Replace", path = "active", value = "False" } } });

        off.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ScimClient.ReadAsync(off)).GetProperty("active").GetBoolean().ShouldBeFalse();
        (await _scim.SetActiveAsync(id, "True")).ShouldBeTrue();
    }

    [Test]
    public async Task Patch_WhenTheValueHasNoPath_ShouldReplaceEachAttribute()
    {
        var id = await _scim.CreateAsync(NewEmail());

        using var response = await _scim.PatchAsync($"Users/{id}", new { Operations = new[] { new { op = "replace", value = new { displayName = "New Name", active = false } } } });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var user = await _scim.UserAsync(id);
        user.GetProperty("displayName").GetString().ShouldBe("New Name");
        user.GetProperty("active").GetBoolean().ShouldBeFalse();
    }

    [TestCase("replace", "active", "no", "invalidValue")]
    [TestCase("replace", "title", "Lead", "invalidPath")]
    [TestCase("add", "displayName", "Other", "invalidPath")]
    [TestCase("remove", "active", null, "invalidPath")]
    public async Task Patch_WhenOneOperationIsNotTaken_ShouldWriteNothing(string op, string path, string? value, string scimType)
    {
        var id = await _scim.CreateAsync(NewEmail(), "Old Name");
        var operations = new object[] { new { op = "replace", path = "displayName", value = "New Name" }, new { op, path, value } };

        using var response = await _scim.PatchAsync($"Users/{id}", new { Operations = operations });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ScimClient.ReadAsync(response)).GetProperty("scimType").GetString().ShouldBe(scimType);
        (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldBe("Old Name");
    }

    private async Task<string> IdOfAsync(string email)
    {
        using var response = await _scim.GetAsync($"Users?filter={Uri.EscapeDataString($"userName eq \"{email}\"")}");
        return (await ScimClient.ReadAsync(response)).GetProperty("Resources")[0].GetProperty("id").GetString()!;
    }
}

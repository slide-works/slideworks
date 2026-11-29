using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Password;

// An admin revoking the review account turns password sign-in off for it: the right password gets the same 401 as a
// wrong one, a session already open ends, and the startup's find-or-create leaves the person rejected. On a host of its
// own, because the revoke changes the one review person the other fixtures sign in as.
[TestFixture]
public class RevokedReviewAccountTests : PasswordSignInFixture
{
    [Test]
    public async Task SignIn_WhenAccountRevoked_ShouldRefuseWithTheSame401AndStayRejected()
    {
        using var earlier = Browser();
        using var signedIn = await SignInAsync(earlier, EMAIL, PASSWORD);
        signedIn.StatusCode.ShouldBe(HttpStatusCode.OK);
        await RevokeAsync(EMAIL);
        using var browser = Browser();

        using var response = await SignInAsync(browser, EMAIL, PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        var body = await BodyAsync(response);
        body.GetProperty("error").GetString().ShouldBe(PasswordSignIn.REFUSED_CODE);
        body.GetProperty("message").GetString().ShouldBe(PasswordSignIn.REFUSED_MESSAGE);
        using var me = await earlier.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        using var scope = Factory.Services.CreateScope();
        var again = await scope.ServiceProvider.GetRequiredService<IUserDirectory>().FindOrCreateApprovedAsync(EMAIL, TestAccountStartup.DISPLAY_NAME);
        again.Access.ShouldBe(UserAccess.Rejected);
    }

    // Ada revokes the person through the admin API, as an admin would on the admin page.
    private async Task RevokeAsync(string email)
    {
        using var ada = ClientFor(TestUser.Ada);
        var view = await ada.GetFromJsonAsync<JsonElement>("/api/admin/users");
        var id = view.GetProperty("users").EnumerateArray()
            .Single(u => u.GetProperty("email").GetString() == email)
            .GetProperty("id").GetGuid();

        using var revoked = await ada.PostAsync($"/api/admin/users/{id}/revoke", content: null);

        revoked.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}

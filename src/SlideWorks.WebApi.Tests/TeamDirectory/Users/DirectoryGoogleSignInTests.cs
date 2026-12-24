using System.Net;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Google;
using SlideWorks.WebApi.Tests.Identity.Google;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using static SlideWorks.WebApi.Tests.TeamDirectory.Users.ScimUsersCalls;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Users;

// The first Google sign-in of a person the directory made (C4): the one case in which a sign-in takes over an account it
// didn't make. Every other account another subject (or none) holds is still refused.
[TestFixture]
public class DirectoryGoogleSignInTests : GoogleSignInFixture
{
    private const string LINKED = "/signin?error=email_linked&returnTo=%2Fdecks";

    private readonly ReadHold _reads = new("Users");
    private readonly WriteHold _writes = new(WriteHold.Writes("UPDATE", "Users"));
    private ScimClient _scim = null!;

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig.Concat(DirectoryOn.Config()));

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.ConfigureAppDbContext(options => options.AddInterceptors(_reads, _writes));

    [OneTimeSetUp]
    public void OpenScim() => _scim = Scim(Factory.Services);

    [OneTimeTearDown]
    public void CloseScim() => _scim.Dispose();

    [TearDown]
    public void Disarm()
    {
        _reads.Disarm();
        _writes.Disarm();
    }

    [Test]
    public async Task GoogleSignIn_WhenTheDirectoryMadeTheAccount_ShouldLinkToIt()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email, "Directory Name");
        using var browser = Browser();

        using var response = await SignInAsync(browser, $"sub-{email}", email.ToUpperInvariant(), "Google Name", picture: "https://images.example/p.png");

        response.Headers.Location!.OriginalString.ShouldBe("/decks");
        var me = await MeAsync(browser);
        me.GetProperty("email").GetString().ShouldBe(email);
        me.GetProperty("access").GetString().ShouldBe("approved");
        me.GetProperty("name").GetString().ShouldBe("Google Name");
        me.GetProperty("pictureUrl").GetString().ShouldBe("https://images.example/p.png");
        (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldBe("Google Name");
        // Linked once: another subject with the email is refused, and the first one still gets in.
        using var other = Browser();
        using var refused = await SignInAsync(other, $"sub-other-{email}", email);
        refused.Headers.Location!.OriginalString.ShouldBe(LINKED);
        await ShouldHaveNoSessionAsync(other);
        using var again = Browser();
        using var second = await SignInAsync(again, $"sub-{email}", email);
        second.Headers.Location!.OriginalString.ShouldBe("/decks");
    }

    [Test]
    public async Task GoogleSignIn_WhenTheEmailIsUnverified_ShouldNotLink()
    {
        var email = NewEmail();
        await _scim.CreateAsync(email);
        using var browser = Browser();

        using var response = await SignInAsync(browser, $"sub-unverified-{email}", email, emailVerified: false);

        response.Headers.Location!.OriginalString.ShouldStartWith("/signin?error=unverified");
        await ShouldHaveNoSessionAsync(browser);
        // Had it linked, this subject would be refused.
        using var owner = Browser();
        using var linked = await SignInAsync(owner, $"sub-{email}", email);
        linked.Headers.Location!.OriginalString.ShouldBe("/decks");
    }

    [TestCase("proxy")]
    [TestCase("review")]
    public async Task GoogleSignIn_WhenAnotherSignInMadeTheAccount_ShouldStillRefuse(string maker)
    {
        var email = NewEmail();
        using (var scope = Factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<IUserDirectory>();
            if (maker == "proxy")
            {
                await users.AdoptByEmailAsync(email, "Proxy Person");
            }
            else
            {
                await users.FindOrCreateApprovedAsync(email, "Review Person");
            }
        }
        using var browser = Browser();

        using var response = await SignInAsync(browser, $"sub-{email}", email);

        response.Headers.Location!.OriginalString.ShouldBe(LINKED);
        await ShouldHaveNoSessionAsync(browser);
        // The store holds the same rule itself, whoever calls it.
        using var again = Factory.Services.CreateScope();
        var directory = again.ServiceProvider.GetRequiredService<IUserDirectory>();
        await Should.ThrowAsync<EmailLinkedException>(() => directory.UpsertAsync($"sub-{email}", email, "Google Name", pictureUrl: null));
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task GoogleSignIn_WhenTheAccountIsTurnedOff_ShouldGiveNoSession(bool byTheDirectory)
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email);
        if (byTheDirectory)
        {
            await _scim.SetActiveAsync(id, false);
        }
        else
        {
            using var ada = ClientFor(TestUser.Ada);
            await AdminDoesAsync(ada, id, "revoke");
        }
        using var browser = Browser();

        using var response = await SignInAsync(browser, $"sub-{email}", email);

        response.Headers.Location!.OriginalString.ShouldStartWith("/signin?error=not_approved");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task Patch_WhenActiveIsFalse_ShouldEndTheirAccess()
    {
        var email = NewEmail();
        var id = await _scim.CreateAsync(email);
        using var browser = Browser();
        using var signIn = await SignInAsync(browser, $"sub-{email}", email);
        await MeAsync(browser);

        (await _scim.SetActiveAsync(id, false)).ShouldBeFalse();

        await ShouldHaveNoSessionAsync(browser);
    }

    // Someone who already has an account changes their Google email to one the directory has made an account for.
    [Test]
    public async Task GoogleSignIn_WhenAnotherPersonsSubjectHasTheEmail_ShouldRefuse()
    {
        var subject = $"sub-moves-{Guid.NewGuid():N}";
        using var first = Browser();
        using var firstSignIn = await SignInAsync(first, subject, NewEmail());
        var taken = NewEmail();
        await _scim.CreateAsync(taken);
        using var browser = Browser();

        using var response = await SignInAsync(browser, subject, taken);

        response.Headers.Location!.OriginalString.ShouldBe(LINKED);
        await ShouldHaveNoSessionAsync(browser);
    }

    // Both sign-ins read the account while nobody has linked it: the database decides who gets it.
    [TestCase(false)]
    [TestCase(true)]
    public async Task GoogleSignIn_WhenTwoArriveAtOnce_ShouldLinkOnlyOneSubject(bool sameSubject)
    {
        var email = NewEmail();
        await _scim.CreateAsync(email);
        using var first = Browser();
        using var second = Browser();
        var firstStart = await StartAsync(first);
        var secondStart = await StartAsync(second);
        var secondSubject = sameSubject ? $"sub-a-{email}" : $"sub-b-{email}";
        Provider.AnswerCode($"a-{email}", Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), $"sub-a-{email}", email, "A", true, firstStart["nonce"].ToString()));
        Provider.AnswerCode($"b-{email}", Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), secondSubject, email, "B", true, secondStart["nonce"].ToString()));
        _reads.Arm();

        var responses = await Task.WhenAll(
            first.GetAsync(Callback($"a-{email}", firstStart["state"].ToString())),
            second.GetAsync(Callback($"b-{email}", secondStart["state"].ToString())));
        _reads.Arrived.ShouldBeGreaterThanOrEqualTo(2);
        _reads.Disarm();

        var locations = responses.Select(r => r.Headers.Location!.OriginalString).ToList();
        locations.ShouldBe(sameSubject ? ["/decks", "/decks"] : ["/decks", LINKED], ignoreOrder: true);
        if (!sameSubject)
        {
            await ShouldHaveNoSessionAsync(locations[0] == LINKED ? first : second);
        }
        foreach (var response in responses)
        {
            response.Dispose();
        }
    }

    // The directory makes the account after the sign-in has found nothing to link to, and before it inserts its own.
    [Test]
    public async Task GoogleSignIn_WhenTheDirectoryMakesTheAccountMidway_ShouldLinkToIt()
    {
        var email = NewEmail();
        using var browser = Browser();
        var made = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _writes.Arm(made.Task);
        var signingIn = SignInAsync(browser, $"sub-{email}", email);
        var bound = Task.Delay(Gate.DefaultLimit);
        (await Task.WhenAny(_writes.Engaged, bound)).ShouldBe(_writes.Engaged);
        var id = await _scim.CreateAsync(email);
        made.SetResult();

        using var response = await signingIn;

        response.Headers.Location!.OriginalString.ShouldBe("/decks");
        (await MeAsync(browser)).GetProperty("email").GetString().ShouldBe(email);
        (await _scim.UserAsync(id)).GetProperty("displayName").GetString().ShouldBe("Test Person");
    }

    private static string Callback(string code, string state)
        => $"{GoogleSignInSetup.CALLBACK_PATH}?code={Uri.EscapeDataString(code)}&state={Uri.EscapeDataString(state)}";
}

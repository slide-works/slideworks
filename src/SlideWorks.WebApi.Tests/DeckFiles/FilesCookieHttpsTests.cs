namespace SlideWorks.WebApi.Tests.DeckFiles;

// The join host and an https public URL: the cookie is Secure, and the join host serves the file routes.
[TestFixture]
public class FilesCookieHttpsTests : GuestFilesFixture
{
    private const string JOIN = "https://join.example";

    protected override string PublicUrl => "https://slides.example";

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SLIDEWORKS_JOIN_URL"] = JOIN };

    [Test]
    public async Task FilesCookie_OnTheJoinHost_ShouldBeSecureAndReadThere()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = new GuestPhone(Factory, JOIN);
        await phone.OpenAsync(code, "/th");

        phone.Set.Single(cookie => cookie.Name == $"sw_files_{code}").Secure.ShouldBeTrue();
        (await phone.ListAsync(code)).Names.ShouldBeEmpty();
        phone.Set.Single(cookie => cookie.Name == $"sw_files_{code}").Secure.ShouldBeTrue();
    }
}

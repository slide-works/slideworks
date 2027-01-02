using Microsoft.Net.Http.Headers;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The sw_files_<code> cookie (SW-569 C11, D10): who a phone has been for one deck, and nothing else.
[TestFixture]
public class FilesCookieTests : GuestFilesFixture
{
    [Test]
    public async Task FilesCookie_ShouldBeSetOnlyForADeckWithAFileForTheAudience()
    {
        var (deck, code) = await GoLiveAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "script.txt");
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await phone.OpenAsync(code);
        await phone.ListAsync(code);
        phone.Cookies.Keys.ShouldBe([GuestCookie.NAME]);

        await GivenFileAsync(deck);
        await phone.ListAsync(code);

        var cookie = Files(phone, code);
        cookie.HttpOnly.ShouldBeTrue();
        cookie.SameSite.ShouldBe(SameSiteMode.Lax);
        cookie.Path.ToString().ShouldBe("/");
        cookie.MaxAge.ShouldBe(TimeSpan.FromDays(10));
        cookie.Secure.ShouldBeFalse();
    }

    [Test]
    public async Task FilesCookie_WhenItIsSet_ShouldLeaveTheAnswerUncached()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();

        // A first visit, which mints sw_guest too; then the same phone, seated.
        using var first = await phone.GetAsync($"/api/join/{code}");
        Files(phone, code).ShouldNotBeNull();
        await JoinAsync(phone, code);
        using var joined = await phone.GetAsync($"/api/join/{code}");
        using var list = await phone.GetAsync($"/api/join/{code}/files");
        using var link = await phone.LinkAsync(code, file);

        foreach (var response in new[] { first, joined, list, link })
        {
            response.Headers.CacheControl!.ToString().ShouldBe("no-store, private");
        }
    }

    [Test]
    public async Task FilesCookie_WhenItsValueIsSentAsAGuestId_ShouldCountAsNobody()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var value = phone.Cookies[$"sw_files_{code}"];
        phone.ForgetGuestId();
        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);

        using var asCookie = NewPhone();
        asCookie.Cookies[GuestCookie.NAME] = value;
        (await asCookie.ListAsync(code)).Names.ShouldBeEmpty();
        await GoneAsync(asCookie.ContentAsync(code, file));
        using var asHeader = NewPhone();
        using var response = await asHeader.SendAsync(HttpMethod.Get, $"/api/join/{code}/files", request => request.Headers.Add(GuestCookie.HEADER, value));
        (await response.Content.ReadAsStringAsync()).ShouldContain("\"files\":[]");

        // The join page takes it for no id at all, and mints one.
        asCookie.Cookies.Remove($"sw_files_{code}");
        await asCookie.OpenAsync(code);
        asCookie.GuestId.ShouldNotBe(value);
    }

    [Test]
    public async Task FilesCookie_WhenItIsAnotherDecksOrMadeUp_ShouldCountAsNobody()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        var (other, otherCode) = await GoLiveAsync();
        var theirs = await GivenFileAsync(other);
        using var phone = NewPhone();
        await JoinAsync(phone, otherCode);
        var guest = phone.GuestId;
        await JoinAsync(phone, code);
        var mine = phone.Cookies[$"sw_files_{code}"];

        using var moved = NewPhone();
        moved.Cookies[$"sw_files_{otherCode}"] = mine;
        (await moved.ListAsync(otherCode)).Names.ShouldBeEmpty();
        await GoneAsync(moved.ContentAsync(otherCode, theirs));

        foreach (var value in new[] { guest, $"{deck} {guest}", mine[..^4] + "AAAA", "%%%" })
        {
            using var forger = NewPhone();
            forger.Cookies[$"sw_files_{code}"] = value;
            (await forger.ListAsync(code)).Names.ShouldBeEmpty();
        }
    }

    [Test]
    public async Task FilesCookie_WhenThePageIsOpenedDailyForAWeek_ShouldStillDownload()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var ids = new HashSet<string> { phone.GuestId };
        await EndAsync(deck);

        for (var day = 0; day < 7; day++)
        {
            Clock.Advance(TimeSpan.FromDays(1));
            phone.ForgetGuestId();
            await phone.OpenAsync(code);
            ids.Add(phone.GuestId).ShouldBeTrue();
        }

        phone.ForgetGuestId();
        (await phone.TextAsync($"/api/join/{code}/files/{file}/content")).ShouldBe("0123456789");
    }

    // The join page's own answer mints the id the guest then joins with, and the cookie already holds it.
    [Test]
    public async Task FilesCookie_WhenTheJoinPageMintsTheGuestId_ShouldRememberIt()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        phone.ForgetGuestId();
        await EndAsync(deck);

        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
    }

    [Test]
    public async Task FilesCookie_WhenSetThroughALanguagePath_ShouldBeReadWithoutOne()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        phone.Cookies.Remove($"sw_files_{code}");

        await phone.OpenAsync(code, "/th");
        Files(phone, code).Path.ToString().ShouldBe("/");
        phone.ForgetGuestId();

        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
        (await phone.ListAsync(code, "/th")).Names.ShouldBe(["handout.pdf"]);
    }

    private static SetCookieHeaderValue Files(GuestPhone phone, string code) => phone.Set.Single(cookie => cookie.Name == $"sw_files_{code}");
}

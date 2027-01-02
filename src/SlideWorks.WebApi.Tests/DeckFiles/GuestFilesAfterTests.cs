using System.Net;
using System.Net.Http.Json;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A guest's files after the talk (SW-569 C11, D4): the same list for 7 days, then nothing.
[TestFixture]
public class GuestFilesAfterTests : GuestFilesFixture
{
    private static readonly DateTimeOffset ENDED = new(2027, 5, 10, 15, 30, 0, TimeSpan.Zero);

    // Moves the clock to a time of day, on a day after every earlier test's.
    private void At(int hour)
        => Clock.Advance(new DateTimeOffset(Clock.GetUtcNow().UtcDateTime.Date.AddDays(1).AddHours(hour), TimeSpan.Zero) - Clock.GetUtcNow());

    [Test]
    public async Task Files_WhenSixDaysHavePassed_ShouldStillDownload()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);

        Clock.Advance(TimeSpan.FromDays(6));
        phone.ForgetGuestId();

        var until = FilesUntil.Label(Clock.GetUtcNow().AddDays(-6), null);
        var (names, said) = await phone.ListAsync(code);
        names.ShouldBe(["handout.pdf"]);
        said.ShouldBe(until);
        (await phone.TextAsync($"/api/join/{code}/files/{file}/content")).ShouldBe("0123456789");
        using var browser = NewPhone();
        (await browser.TextAsync(await phone.LinkUrlAsync(code, file))).ShouldBe("0123456789");
    }

    // The phone app's web view: the app's guest id is gone after 12 hours, so the page arrives with a new one.
    [Test]
    public async Task Files_WhenThePhoneHasANewGuestId_ShouldStillListAndLink()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var joinedAs = phone.GuestId;
        await EndAsync(deck);
        Clock.Advance(TimeSpan.FromDays(2));
        phone.ForgetGuestId();

        await phone.OpenAsync(code);

        phone.GuestId.ShouldNotBe(joinedAs);
        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
        var link = await phone.LinkUrlAsync(code, file);
        link.ShouldStartWith("/api/join/downloads/");
        using var browser = NewPhone();
        (await browser.TextAsync(link)).ShouldBe("0123456789");
    }

    [Test]
    public async Task Files_WhenTheLastDayIsOver_ShouldBeGone()
    {
        At(15);
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);
        var cutOff = FilesUntil.CutOff(Clock.GetUtcNow());

        Clock.Advance(cutOff - Clock.GetUtcNow() - TimeSpan.FromMinutes(1));
        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
        var link = await phone.LinkUrlAsync(code, file);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var (names, until) = await phone.ListAsync(code);
        names.ShouldBeEmpty();
        until.ShouldBeNull();
        await GoneAsync(phone.ContentAsync(code, file));
        await GoneAsync(phone.LinkAsync(code, file));
        await GoneAsync(phone.GetAsync(link));
    }

    [Test]
    public async Task Files_WhenTheGuestWasAtTwoSessions_ShouldBeTheLaterOnes()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck, "free.txt");
        var held = (await DeckFileSeed.AddAsync(Factory, deck, "answers.pdf", slides: [1], toAudience: true)).Id;
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);
        Clock.Advance(TimeSpan.FromDays(5));
        await StartAsync(deck);
        await JoinAsync(phone, code);
        await DeckFileSeed.HandOutAsync(Factory, deck, held);
        await EndAsync(deck);

        // Past the first session's last day, inside the second's.
        Clock.Advance(TimeSpan.FromDays(6));

        var (names, until) = await phone.ListAsync(code);
        names.ShouldBe(["answers.pdf", "free.txt"]);
        until.ShouldBe(FilesUntil.Label(Clock.GetUtcNow().AddDays(-6), null));
    }

    // The page makes no file call during these talks, so the cookie is set only as the phone opens the join page.
    [Test]
    public async Task Files_WhenItIsAWeeklyTalksFourthSession_ShouldStillListSixDaysLater()
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        for (var week = 0; week < 4; week++)
        {
            if (week > 0)
            {
                Clock.Advance(TimeSpan.FromDays(7));
                phone.ForgetGuestId();
                await StartAsync(deck);
            }
            await JoinAsync(phone, code);
            await EndAsync(deck);
        }

        Clock.Advance(TimeSpan.FromDays(6));
        phone.ForgetGuestId();

        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
    }

    [Test]
    public async Task Files_WhenOnlyADailyTalksFourthSessionHandedOneOut_ShouldDownloadTheNextDay()
    {
        var (deck, code) = await GoLiveAsync();
        var held = (await DeckFileSeed.AddAsync(Factory, deck, "answers.pdf", slides: [1], toAudience: true)).Id;
        using var phone = NewPhone();
        for (var day = 0; day < 4; day++)
        {
            if (day > 0)
            {
                Clock.Advance(TimeSpan.FromDays(1));
                phone.ForgetGuestId();
                await StartAsync(deck);
            }
            await JoinAsync(phone, code);
            if (day == 3)
            {
                await DeckFileSeed.HandOutAsync(Factory, deck, held);
            }
            await EndAsync(deck);
        }

        Clock.Advance(TimeSpan.FromDays(1));
        phone.ForgetGuestId();

        (await phone.ListAsync(code)).Names.ShouldBe(["answers.pdf"]);
        (await phone.TextAsync($"/api/join/{code}/files/{held}/content")).ShouldBe("answers.pdf");
    }

    [Test]
    public async Task Files_WhenOnePhoneWasAtTwoDecks_ShouldEachKeepItsOwn()
    {
        var (first, firstCode) = await GoLiveAsync();
        var firstFile = await GivenFileAsync(first, "first.txt", "first");
        var (second, secondCode) = await GoLiveAsync();
        await GivenFileAsync(second, "second.txt", "second");
        using var phone = NewPhone();
        await JoinAsync(phone, firstCode);
        await EndAsync(first);
        phone.ForgetGuestId();
        await JoinAsync(phone, secondCode);
        await EndAsync(second);
        Clock.Advance(TimeSpan.FromDays(1));
        phone.ForgetGuestId();

        (await phone.ListAsync(firstCode)).Names.ShouldBe(["first.txt"]);
        (await phone.ListAsync(secondCode)).Names.ShouldBe(["second.txt"]);
        await GoneAsync(phone.ContentAsync(secondCode, firstFile));
    }

    [Test]
    public async Task Files_WhenTheDeckGoesToTrash_ShouldBeGone()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);
        var link = await phone.LinkUrlAsync(code, file);
        (await phone.TextAsync(link)).ShouldBe("0123456789");

        using var delete = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}") { Content = JsonContent.Create(new { confirmed = true }) };
        using var trashed = await Client.SendAsync(delete);
        trashed.IsSuccessStatusCode.ShouldBeTrue();

        (await phone.GetAsync($"/api/join/{code}/files").OkAsync(HttpStatusCode.NotFound)).Text("error").ShouldBe("no_session");
        (await phone.ContentAsync(code, file).OkAsync(HttpStatusCode.NotFound)).Text("error").ShouldBe("no_session");
        await GoneAsync(phone.GetAsync(link));
    }

    [Test]
    public async Task Files_WhenTheTalkRanPastMidnight_ShouldHaveACookieThatOutlivesTheLastDay()
    {
        At(23);
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await phone.OpenAsync(code);
        var setAt = Clock.GetUtcNow();
        var lifetime = phone.Set.Single(cookie => cookie.Name == $"sw_files_{code}").MaxAge!.Value;
        Clock.Advance(TimeSpan.FromHours(2));
        await EndAsync(deck);

        var cutOff = FilesUntil.CutOff(Clock.GetUtcNow());

        (setAt + lifetime).ShouldBeGreaterThan(cutOff);
        Clock.Advance(cutOff - Clock.GetUtcNow() - TimeSpan.FromMinutes(1));
        phone.ForgetGuestId();
        (await phone.ListAsync(code)).Names.ShouldBe(["handout.pdf"]);
    }

    [TestCase("th", "17 พฤษภาคม")]
    [TestCase("ja", "5月17日")]
    public async Task Until_WhenThePageIsInThaiOrJapanese_ShouldUseThatLanguage(string language, string expected)
    {
        var (deck, code) = await GoLiveAsync();
        await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        await EndAsync(deck);

        var (_, until) = await phone.ListAsync(code, $"/{language}");

        until.ShouldBe(FilesUntil.Label(Clock.GetUtcNow(), language));
        FilesUntil.Label(ENDED, language).ShouldBe(expected);
    }

    [Test]
    public void Label_ShouldBeAGregorianDayInEveryLanguage()
    {
        FilesUntil.Label(ENDED, null).ShouldBe("17 May");
        FilesUntil.Label(ENDED, "en").ShouldBe("17 May");
        LanguageCatalogue.All.ShouldNotBeEmpty();
        LanguageCatalogue.All.Where(language => !FilesUntil.Label(ENDED, language.Code).Contains("17")).ShouldBeEmpty();
    }

    [TestCase("2027-05-10T00:00:00Z")]
    [TestCase("2027-05-10T23:59:59Z")]
    [TestCase("2027-05-11T06:00:00+07:00")]
    public void CutOff_ShouldBeTheStartOfTheDayAfterTheSeventh(string ended)
    {
        var at = DateTimeOffset.Parse(ended, System.Globalization.CultureInfo.InvariantCulture);

        FilesUntil.CutOff(at).ShouldBe(new DateTimeOffset(2027, 5, 18, 0, 0, 0, TimeSpan.Zero));
    }
}

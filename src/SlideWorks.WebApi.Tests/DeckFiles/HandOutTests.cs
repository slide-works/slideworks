using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// POST /api/decks/{id}/files/{file}/hand-out (SW-569 C8): who may press, what is refused and in which order, and that
// any number of presses write one handout.
[TestFixture]
[CancelAfter(120000)]
public class HandOutTests : HandOutFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    [Test]
    public async Task HandOut_WhenLive_ShouldAnswer204AndRecordWhoPressed()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        using var changed = Watch(Factory.Services, deck);

        var status = await StatusOfPressAsync(deck, file);

        status.ShouldBe(204);
        var row = await ReadDbAsync(db => db.DeckFileHandouts.SingleAsync(h => h.FileId == file));
        var sam = await ReadDbAsync(db => db.Users.Where(u => u.Email == TestUser.Sam.Email).Select(u => u.Id).SingleAsync());
        (row.SessionId, row.UserId, row.At).ShouldBe((session, sam, Clock.GetUtcNow()));
        (await HandedOutEntriesAsync(deck)).ShouldBe(["handed out worksheet.pdf"]);
        (await RoomAsync(deck, session)).ShouldBe([file]);
        await changed.NextAsync();
    }

    [Test]
    public async Task HandOut_WhenThereIsNoSession_ShouldBeNotLive()
    {
        var deck = await DeckWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);

        await PressAsync(Client, deck, file)
            .RefusedAsync(HttpStatusCode.Conflict, "not_live", "Start the live session first. Nobody has joined yet.");

        (await HandoutCountAsync(file)).ShouldBe(0);
        (await HandedOutEntriesAsync(deck)).ShouldBeEmpty();
    }

    // Presenters only is said before not live, and before a file with no slide is let through.
    [TestCase(1, true)]
    [TestCase(1, false)]
    [TestCase(0, true)]
    public async Task HandOut_WhenTheFileIsForPresenters_ShouldBeNotForAudience(int slide, bool live)
    {
        var deck = await DeckWithTwoSlidesAsync();
        if (live)
        {
            await StartAsync(deck);
        }
        var file = (await DeckFileSeed.AddAsync(Factory, deck, "answers.pdf", slides: slide == 0 ? [] : [slide])).Id;

        await PressAsync(Client, deck, file)
            .RefusedAsync(HttpStatusCode.Conflict, "not_for_audience", "That file is for presenters only.");

        (await HandoutCountAsync(file)).ShouldBe(0);
    }

    // Gone is said before presenters only and before not live.
    [TestCase("never")]
    [TestCase("removed")]
    [TestCase("another deck's")]
    public async Task HandOut_WhenTheDeckHasNoSuchFile_ShouldBeFileNotFound(string which)
    {
        var deck = await DeckWithTwoSlidesAsync();
        var file = which switch
        {
            "removed" => (await DeckFileSeed.AddAsync(Factory, deck, "old.pdf", removed: true)).Id,
            "another deck's" => await GivenWaitingFileAsync(await DeckWithTwoSlidesAsync()),
            _ => "df_none",
        };

        await GoneAsync(PressAsync(Client, deck, file));

        (await HandoutCountAsync(file)).ShouldBe(0);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task HandOut_WhenTheFileGoesWithNoSlide_ShouldAnswer204AndWriteNothing(bool live)
    {
        var deck = await DeckWithTwoSlidesAsync();
        if (live)
        {
            await StartAsync(deck);
        }
        var file = (await DeckFileSeed.AddAsync(Factory, deck, "agenda.pdf", toAudience: true)).Id;

        var status = await StatusOfPressAsync(deck, file);

        status.ShouldBe(204);
        (await HandoutCountAsync(file)).ShouldBe(0);
        (await HandedOutEntriesAsync(deck)).ShouldBeEmpty();
    }

    // The callers of docs/access.md, on a deck inside a parent where the row needs one.
    [TestCase("owner", 204)]
    [TestCase("parent owner", 204)]
    [TestCase("named write", 204)]
    [TestCase("named read", 403)]
    [TestCase("team write", 204)]
    [TestCase("team read", 403)]
    [TestCase("parent write", 204)]
    [TestCase("parent team write", 204)]
    [TestCase("parent read", 403)]
    [TestCase("named, private", 404)]
    [TestCase("link only", 403)]
    public async Task HandOut_ByEachCaller_ShouldBeAllowedOrRefused(string caller, int expected)
    {
        var person = caller == "owner" ? TestUser.Sam : TestUser.NewApproved();
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await GiveAsync(deck, caller, person);
        using var client = ClientFor(person);

        using var response = await PressAsync(client, deck, file);

        var body = await response.Content.ReadAsStringAsync();
        ((int)response.StatusCode).ShouldBe(expected, body);
        if (expected == 403)
        {
            body.ShouldContain("Only a person who can present the deck can hand out its files");
        }
        (await HandoutCountAsync(file)).ShouldBe(expected == 204 ? 1 : 0);
    }

    // Access is asked before the file: a person who may not present learns nothing about which ids are files.
    [TestCase("named read", 403)]
    [TestCase("named, private", 404)]
    public async Task HandOut_WhenRefusedAccess_ShouldNotSayWhetherTheFileIsThere(string caller, int expected)
    {
        var person = TestUser.NewApproved();
        var deck = await DeckWithTwoSlidesAsync();
        await GiveAsync(deck, caller, person);
        using var client = ClientFor(person);

        using var response = await PressAsync(client, deck, "df_none");

        ((int)response.StatusCode).ShouldBe(expected);
        (await response.Content.ReadAsStringAsync()).ShouldNotContain("file_not_found");
    }

    [Test]
    public async Task HandOut_WhenSignedOut_ShouldBeUnauthorised()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await PressAsync(anonymous, deck, file);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await HandoutCountAsync(file)).ShouldBe(0);
    }

    [Test]
    public async Task HandOut_WhenWaitingForApproval_ShouldBeRefusedAsTheDeckPageIs()
    {
        var pending = TestUser.NewPending();
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await SharingApi.PutOkAsync(Client, deck, "named", pending.Email);
        using var client = ClientFor(pending);

        using var page = await client.GetAsync($"/api/decks/{deck}");
        using var press = await PressAsync(client, deck, file);

        page.IsSuccessStatusCode.ShouldBeFalse();
        press.StatusCode.ShouldBe(page.StatusCode, await press.Content.ReadAsStringAsync());
        (await HandoutCountAsync(file)).ShouldBe(0);
    }

    // The route is for people: an agent's token signs nobody in there.
    [Test]
    public async Task HandOut_WithAnAgentsToken_ShouldBeUnauthorised()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        using var client = ClientFor(TestUser.Anonymous);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", agent.Tokens.AccessToken);

        using var response = await PressAsync(client, deck, file);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await HandoutCountAsync(file)).ShouldBe(0);
    }

    [Test]
    public async Task HandOut_WhenPressedTwiceAtOnce_ShouldWriteOneRowAndOneEntry()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var presses = new TwoPresses();
        BeforeAccess = _ => presses.ArriveAsync();

        var statuses = await Task.WhenAll(StatusOfPressAsync(deck, file), StatusOfPressAsync(deck, file));

        BeforeAccess = null;
        statuses.ShouldBe([204, 204]);
        (await HandoutCountAsync(file)).ShouldBe(1);
        (await HandedOutEntriesAsync(deck)).ShouldBe(["handed out worksheet.pdf"]);
    }

    [Test]
    public async Task HandOut_WhenPressedAgain_ShouldTellThePhonesAndScreensAndWriteNothing()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        using var changed = Watch(Factory.Services, deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        await changed.NextAsync();

        var again = await StatusOfPressAsync(deck, file);

        again.ShouldBe(204);
        await changed.NextAsync();
        (await HandoutCountAsync(file)).ShouldBe(1);
        (await HandedOutEntriesAsync(deck)).ShouldBe(["handed out worksheet.pdf"]);
    }

    // Pressing again tells the phones at once, without waiting for the retry of a first press whose telling failed.
    [Test]
    public async Task HandOut_WhenTheFirstRefreshFails_ShouldReachThePhonesOnTheNextPress()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        using var changed = Watch(Factory.Services, deck);
        Faults.Fail(deck);

        var first = await StatusOfPressAsync(deck, file);
        await changed.NextAsync();
        var second = await StatusOfPressAsync(deck, file);
        await changed.NextAsync();
        var pushed = await guest.NextAudienceAsync();

        (first, second).ShouldBe((204, 204));
        FileIds(joined).ShouldBeEmpty();
        FileIds(pushed).ShouldBe([file]);
        (await HandoutCountAsync(file)).ShouldBe(1);
        (await HandedOutEntriesAsync(deck)).ShouldBe(["handed out worksheet.pdf"]);
    }

    [Test]
    public async Task HandOut_WhenTheRefreshFailsOnARepeatedPress_ShouldAnswer204AndSayTheFilesChanged()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        using var changed = Watch(Factory.Services, deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        await changed.NextAsync();
        Faults.Fail(deck);

        var again = await StatusOfPressAsync(deck, file);

        again.ShouldBe(204);
        await changed.NextAsync();
    }

    // The press is past every check it makes outside the deck's lock when the file changes.
    [TestCase("removed", 404)]
    [TestCase("presenters only", 409)]
    [TestCase("replaced", 204)]
    public async Task HandOut_WhenTheFileChangesJustBefore_ShouldGoByWhatItIsNow(string change, int expected)
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        var gate = new Gate();
        gate.Arm(deck);
        BeforeAccess = gate.PassAsync;
        var press = StatusOfPressAsync(deck, file);
        await gate.EnteredAsync();

        await ChangeAsync(deck, file, change);
        gate.Release();

        (await press).ShouldBe(expected);
        (await HandoutCountAsync(file)).ShouldBe(expected == 204 ? 1 : 0);
        (await RoomAsync(deck, session)).ShouldBe(expected == 204 ? [file] : []);
    }

    [Test]
    public async Task HandOut_WhenTheSlideIsDeletedJustBefore_ShouldAnswer204AndLeaveTheRoomWithTheFile()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        var waiting = await RoomAsync(deck, session);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck, slide = 1 });

        var status = await StatusOfPressAsync(deck, file);

        status.ShouldBe(204);
        waiting.ShouldBeEmpty();
        (await HandoutCountAsync(file)).ShouldBe(0);
        (await RoomAsync(deck, session)).ShouldBe([file]);
    }

    // The right to present goes after the press's first check, before it has the deck's lock: the check under the lock says so.
    [Test]
    public async Task HandOut_WhenAccessIsTakenAwayWhileItWaits_ShouldBeRefused()
    {
        var person = TestUser.NewApproved();
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await GiveAsync(deck, "named write", person);
        using var client = ClientFor(person);
        var gate = new Gate();
        gate.Arm(deck);
        AfterAccess = gate.PassAsync;
        var press = PressAsync(client, deck, file);
        await gate.EnteredAsync();

        await SharePeopleAsync(deck, "named", "read", person);
        gate.Release();

        using var response = await press;
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden, body);
        body.ShouldContain("Only a person who can present the deck can hand out its files");
        (await HandoutCountAsync(file)).ShouldBe(0);
        (await HandedOutEntriesAsync(deck)).ShouldBeEmpty();
    }

    // C8: a press that found the session open counts for it. On Postgres the session's end is committed while the press,
    // which has read it as open, is held before its own commit. SQLite has one writer, which the press holds, so End is
    // only sent there and lands after the press.
    [Test]
    public async Task HandOut_WhenTheTalkEndsWhileItIsWriting_ShouldCountForThatSession()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        var gate = new Gate();
        gate.Arm(deck);
        BeforeEntry = gate.PassAsync;
        var press = StatusOfPressAsync(deck, file);
        await gate.EnteredAsync();

        Task end;
        if (TestDb.IsPostgres)
        {
            await DeckFileSeed.EndSessionAsync(Factory, deck);
            end = Task.CompletedTask;
        }
        else
        {
            end = EndAsync(deck);
        }
        gate.Release();

        (await press).ShouldBe(204);
        await end;
        (await HandoutCountAsync(file)).ShouldBe(1);
        (await RoomAsync(deck, session)).ShouldBe([file]);
    }

    [Test]
    public async Task HandOut_WhenTheTalkEndsBeforeItWrites_ShouldBeNotLive()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        var gate = new Gate();
        gate.Arm(deck);
        BeforeAccess = gate.PassAsync;
        var press = PressAsync(Client, deck, file);
        await gate.EnteredAsync();

        // Ending asks the same access question, which the gate, armed once, lets through.
        await EndAsync(deck);
        gate.Release();

        await press.RefusedAsync(HttpStatusCode.Conflict, "not_live", "Start the live session first. Nobody has joined yet.");
        (await HandoutCountAsync(file)).ShouldBe(0);
        (await RoomAsync(deck, session)).ShouldBeEmpty();
    }

    private async Task ChangeAsync(string deck, string file, string change)
    {
        if (change == "removed")
        {
            using var removed = await Client.DeleteAsync(DeckFileRoutes.Url(deck, $"/{file}"));
            removed.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        }
        else if (change == "presenters only")
        {
            await SetAudienceAsync(deck, file, false);
        }
        else
        {
            await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file}/versions"), new StringContent("newer")).OkAsync();
        }
    }

    // Gives the person the deck in the way the caller's row of docs/access.md says.
    private async Task GiveAsync(string deck, string caller, TestUser person)
    {
        if (caller == "owner")
        {
            return;
        }
        using var first = await ClientFor(person).GetAsync("/api/decks");
        var parent = caller.StartsWith("parent", StringComparison.Ordinal) ? await DeckWithTwoSlidesAsync() : null;
        var target = parent ?? deck;
        switch (caller)
        {
            case "parent owner":
                await ReadDbAsync(async db =>
                {
                    var owner = await db.Users.Where(u => u.Email == person.Email).Select(u => u.Id).SingleAsync();
                    return await db.Decks.Where(d => d.Id == parent).ExecuteUpdateAsync(set => set.SetProperty(d => d.OwnerId, owner));
                });
                break;
            case "named write" or "parent write":
                await SharePeopleAsync(target, "named", "write", person);
                break;
            case "named read" or "parent read":
                await SharePeopleAsync(target, "named", "read", person);
                break;
            case "team write" or "parent team write" or "team read":
                await SharingApi.PutOkAsync(Client, target, "named");
                var team = await TeamSeed.GroupAsync(Factory, $"Team {Guid.NewGuid():N}", person.Email);
                await TeamSeed.DeckGrantAsync(Factory, target, team, caller == "team read" ? DeckViewerAccess.Read : DeckViewerAccess.Write);
                break;
            case "named, private":
                await SharePeopleAsync(target, "named", "write", person);
                await SharingApi.PutOkAsync(Client, target, "private", person.Email);
                break;
            case "link only":
                await SharingApi.PutOkAsync(Client, target, "link");
                break;
        }
        if (parent is not null)
        {
            await FamilySeed.PutInsideAsync(Factory, deck, parent);
        }
    }

    private async Task SharePeopleAsync(string deck, string level, string access, TestUser person)
    {
        using var response = await SharingApi.PutAsync(Client, deck, new { level, people = new[] { new { email = person.Email, access } } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }
}

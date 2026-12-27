using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

// SW-1922 C4: folders are made, renamed, deleted and filled by one person. The fixture's app is shared, so a test that
// reads or counts a person's folders acts as someone new.
[TestFixture]
public class FoldersTests : ApiTestFixture
{
    [Test]
    public async Task Folder_WhenCreated_ShouldShowInTheLibraryWithItsNameTrimmed()
    {
        using var me = ClientFor(TestUser.NewApproved());

        var folder = await FolderApi.CreateAsync(me, "  Leadership  ");

        FolderApi.Folders(await FolderApi.LibraryAsync(me)).ShouldBe([(folder, "Leadership")]);
    }

    [Test]
    public async Task Folder_WhenRenamed_ShouldKeepItsDecks()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(me);
        var folder = await FolderApi.CreateAsync(me, "Talks");
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, folder));

        using var response = await FolderApi.RenameAsync(me, folder, " Old talks ");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var library = await FolderApi.LibraryAsync(me);
        FolderApi.Folders(library).ShouldBe([(folder, "Old talks")]);
        FolderApi.Placed(FolderApi.Own(library, deck)).ShouldBe((folder, false));
    }

    [Test]
    public async Task Folder_WhenOnlyTheCaseOfItsNameChanges_ShouldRename()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var folder = await FolderApi.CreateAsync(me, "talks");

        using var response = await FolderApi.RenameAsync(me, folder, "Talks");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        FolderApi.Folders(await FolderApi.LibraryAsync(me)).ShouldBe([(folder, "Talks")]);
    }

    [Test]
    public async Task Folder_WhenDeleted_ShouldLeaveItsDecksInNoFolder()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(me);
        var folder = await FolderApi.CreateAsync(me, "Short lived");
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, folder));
        await FolderApi.NoContentAsync(FolderApi.PinAsync(me, deck));

        await FolderApi.NoContentAsync(me.DeleteAsync($"/api/folders/{folder}"));

        var library = await FolderApi.LibraryAsync(me);
        FolderApi.Folders(library).ShouldBeEmpty();
        FolderApi.Placed(FolderApi.Own(library, deck)).ShouldBe((null, true));
        (await ReadAsync(db => db.DeckFolders.Where(f => f.Id == folder).Select(f => f.DeletedAt).SingleAsync())).ShouldBe(Clock.GetUtcNow());
        await FolderApi.RefusedAsync(me.DeleteAsync($"/api/folders/{folder}"), HttpStatusCode.NotFound, "Folder not found");
    }

    [Test]
    public async Task Folder_WhenItsNameWasADeletedFolders_ShouldBeCreated()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var first = await FolderApi.CreateAsync(me, "Again");
        await FolderApi.NoContentAsync(me.DeleteAsync($"/api/folders/{first}"));

        var second = await FolderApi.CreateAsync(me, "again");

        FolderApi.Folders(await FolderApi.LibraryAsync(me)).ShouldBe([(second, "again")]);
    }

    [TestCase("🎤 Talks 🧑🏽‍🤝‍🧑🏿")]
    [TestCase("123456789 123456789 123456789 123456789 123456789 1234567890")]
    [TestCase("🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤")]
    public async Task Folder_WhenItsNameHasEmojiOrIsAsLongAsAllowed_ShouldKeepIt(string name)
    {
        using var me = ClientFor(TestUser.NewApproved());

        var folder = await FolderApi.CreateAsync(me, name);

        FolderApi.Folders(await FolderApi.LibraryAsync(me)).ShouldBe([(folder, name)]);
    }

    [TestCase("POST", "   ", HttpStatusCode.BadRequest, "name: give the folder a name")]
    [TestCase("POST", null, HttpStatusCode.BadRequest, "name: give the folder a name")]
    [TestCase("POST", "1234567890123456789012345678901234567890123456789012345678901", HttpStatusCode.BadRequest, "name: up to 60 characters")]
    [TestCase("POST", " TAKEN ", HttpStatusCode.Conflict, "You already have a folder called \"TAKEN\".")]
    [TestCase("PUT", "", HttpStatusCode.BadRequest, "name: give the folder a name")]
    [TestCase("PUT", "1234567890123456789012345678901234567890123456789012345678901", HttpStatusCode.BadRequest, "name: up to 60 characters")]
    [TestCase("PUT", "taken", HttpStatusCode.Conflict, "You already have a folder called \"taken\".")]
    public async Task Folder_WhenRefused_ShouldChangeNothing(string method, string? name, HttpStatusCode status, string error)
    {
        using var me = ClientFor(TestUser.NewApproved());
        var taken = await FolderApi.CreateAsync(me, "Taken");
        var other = await FolderApi.CreateAsync(me, "Other");
        var path = method == "POST" ? "/api/folders" : $"/api/folders/{other}";

        await FolderApi.RefusedAsync(me.SendAsync(new HttpRequestMessage(new HttpMethod(method), path) { Content = JsonContent.Create(new { name }) }), status, error);

        FolderApi.Folders(await FolderApi.LibraryAsync(me)).ShouldBe([(other, "Other"), (taken, "Taken")]);
    }

    [Test]
    public async Task Folder_WhenThereAreAHundred_ShouldRefuseOneMoreAndChangeNothing()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var gone = await FolderApi.CreateAsync(me, "Gone");
        await FolderApi.NoContentAsync(me.DeleteAsync($"/api/folders/{gone}"));
        for (var i = 0; i < 100; i++)
        {
            await FolderApi.CreateAsync(me, $"Folder {i}");
        }

        await FolderApi.RefusedAsync(me.PostAsJsonAsync("/api/folders", new { name = "One more" }), HttpStatusCode.BadRequest, "folders: up to 100");

        var folders = FolderApi.Folders(await FolderApi.LibraryAsync(me));
        folders.Count.ShouldBe(100);
        folders.Select(f => f.Name).ShouldNotContain("One more");
    }

    [Test]
    public async Task Folder_WhenItIsSomeoneElses_ShouldSayFolderNotFound()
    {
        using var me = ClientFor(TestUser.NewApproved());
        using var them = ClientFor(TestUser.NewApproved());
        var theirs = await FolderApi.CreateAsync(them, "Theirs");
        var deck = await SharingApi.CreateDeckAsync(me);
        var mine = await FolderApi.CreateAsync(me, "Mine");
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, mine));

        await FolderApi.RefusedAsync(FolderApi.FileAsync(me, deck, theirs), HttpStatusCode.NotFound, "Folder not found");
        await FolderApi.RefusedAsync(FolderApi.RenameAsync(me, theirs, "Taken over"), HttpStatusCode.NotFound, "Folder not found");
        await FolderApi.RefusedAsync(me.DeleteAsync($"/api/folders/{theirs}"), HttpStatusCode.NotFound, "Folder not found");

        FolderApi.Folders(await FolderApi.LibraryAsync(them)).ShouldBe([(theirs, "Theirs")]);
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(me), deck)).ShouldBe((mine, false));
    }

    [Test]
    public async Task File_WhenTheFolderIsUnknownOrDeleted_ShouldChangeNothing()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(me);
        var kept = await FolderApi.CreateAsync(me, "Kept");
        var gone = await FolderApi.CreateAsync(me, "Gone");
        await FolderApi.NoContentAsync(me.DeleteAsync($"/api/folders/{gone}"));
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, kept));

        await FolderApi.RefusedAsync(FolderApi.FileAsync(me, deck, gone), HttpStatusCode.NotFound, "Folder not found");
        await FolderApi.RefusedAsync(FolderApi.FileAsync(me, deck, "fld_nothing"), HttpStatusCode.NotFound, "Folder not found");

        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(me), deck)).ShouldBe((kept, false));
    }

    [Test]
    public async Task File_WhenTakenOutOfItsFolder_ShouldBeInNone()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(me);
        var folder = await FolderApi.CreateAsync(me, "Talks");
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, folder));

        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, null));

        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(me), deck)).ShouldBe((null, false));
    }

    [Test]
    public async Task File_WhenTheDeckIsSharedWithMe_ShouldShowOnlyInMyLibrary()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        using var alex = ClientFor(TestUser.Alex);
        var deck = await SharingApi.CreateDeckAsync(alex);
        await FolderApi.ShareAsync(alex, deck, me);
        var folder = await FolderApi.CreateAsync(mine, "From others");

        await FolderApi.NoContentAsync(FolderApi.FileAsync(mine, deck, folder));

        FolderApi.Placed(FolderApi.Shared(await FolderApi.LibraryAsync(mine), deck)).ShouldBe((folder, false));
        var theirs = await FolderApi.LibraryAsync(alex);
        FolderApi.Placed(FolderApi.Own(theirs, deck)).ShouldBe((null, false));
        theirs.GetRawText().ShouldNotContain(folder);
    }

    [Test]
    public async Task File_WhenIOnlyHoldTheLinkOrTheDeckIsGone_ShouldSayDeckNotFound()
    {
        using var me = ClientFor(TestUser.NewApproved());
        using var alex = ClientFor(TestUser.Alex);
        var linked = await SharingApi.CreateDeckAsync(alex);
        await SharingApi.PutOkAsync(alex, linked, "link");
        var deleted = await SharingApi.CreateDeckAsync(me);
        using var removed = await me.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deleted}") { Content = JsonContent.Create(new { confirmed = true }) });
        removed.StatusCode.ShouldBe(HttpStatusCode.NoContent, await removed.Content.ReadAsStringAsync());
        var folder = await FolderApi.CreateAsync(me, "Talks");

        foreach (var deck in new[] { linked, deleted, "nothinghere1" })
        {
            await FolderApi.RefusedAsync(FolderApi.FileAsync(me, deck, folder), HttpStatusCode.NotFound, "Deck not found");
        }

        (await ReadAsync(db => db.DeckPlacements.CountAsync(p => p.DeckId == linked || p.DeckId == deleted))).ShouldBe(0);
    }

    // Who owns the parent, and whether the deck inside is theirs too.
    [TestCase(true, true)]
    [TestCase(false, false)]
    [TestCase(true, false)]
    [TestCase(false, true)]
    public async Task File_WhenTheDeckFollowsItsParent_ShouldRefuse(bool myParent, bool myDeck)
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        using var alex = ClientFor(TestUser.Alex);
        var parent = await SharingApi.CreateDeckAsync(myParent ? mine : alex);
        var deck = await SharingApi.CreateDeckAsync(myDeck ? mine : alex);
        if (!myParent)
        {
            await FolderApi.ShareAsync(alex, parent, me);
        }
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        await FolderApi.RefusedAsync(FolderApi.FileAsync(mine, deck, folder), HttpStatusCode.Conflict, "This deck follows the deck it is inside.");
        await FolderApi.RefusedAsync(FolderApi.FileAsync(mine, deck, null), HttpStatusCode.Conflict, "This deck follows the deck it is inside.");

        (await ReadAsync(db => db.DeckPlacements.CountAsync(p => p.DeckId == deck))).ShouldBe(0);
        await FolderApi.NoContentAsync(FolderApi.PinAsync(mine, deck));
    }

    // I have the deck inside, and not the parent: my own inside a parent no longer shared with me, or one shared alone. A
    // parent open to me by its link is not one I have, and refusing would tell me the deck is inside it.
    [TestCase(true, false)]
    [TestCase(false, false)]
    [TestCase(true, true)]
    [TestCase(false, true)]
    public async Task File_WhenIHaveOnlyTheDeckInside_ShouldFileIt(bool myDeck, bool parentOpenByLink)
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        using var alex = ClientFor(TestUser.Alex);
        var parent = await SharingApi.CreateDeckAsync(alex);
        var deck = await SharingApi.CreateDeckAsync(myDeck ? mine : alex);
        if (!myDeck)
        {
            await FolderApi.ShareAsync(alex, deck, me);
        }
        if (parentOpenByLink)
        {
            await SharingApi.PutOkAsync(alex, parent, "link");
            using var opened = await mine.GetAsync($"/api/play/{parent}");
            opened.StatusCode.ShouldBe(HttpStatusCode.OK);
        }
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        await FolderApi.NoContentAsync(FolderApi.FileAsync(mine, deck, folder));

        (await ReadAsync(db => db.DeckPlacements.Where(p => p.DeckId == deck).Select(p => p.FolderId).SingleAsync())).ShouldBe(folder);
    }

    [Test]
    public async Task Folder_WhenTheSameNameIsMadeSeveralTimesAtOnce_ShouldKeepOne()
    {
        using var me = ClientFor(TestUser.NewApproved());
        await FolderApi.LibraryAsync(me);

        var responses = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => me.PostAsJsonAsync("/api/folders", new { name = "Twice" })));

        var statuses = responses.Select(r => r.StatusCode).Order().ToList();
        statuses.ShouldBe([HttpStatusCode.Created, .. Enumerable.Repeat(HttpStatusCode.Conflict, 7)]);
        FolderApi.Folders(await FolderApi.LibraryAsync(me)).Select(f => f.Name).ShouldBe(["Twice"]);
    }

    [Test]
    public async Task File_WhenSaved_ShouldLeaveNoActivityAndNoEvent()
    {
        using var me = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(me);
        var before = await DeckSeed.ActivityAsync(me, deck);
        before.ShouldNotBeEmpty();
        var updatedAt = await ReadAsync(db => db.Decks.Where(d => d.Id == deck).Select(d => new { d.UpdatedAt, d.Revision }).SingleAsync());
        using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var folder = await FolderApi.CreateAsync(me, "Talks");
        await FolderApi.NoContentAsync(FolderApi.FileAsync(me, deck, folder));
        await FolderApi.NoContentAsync(FolderApi.PinAsync(me, deck));
        using var renamed = await FolderApi.RenameAsync(me, folder, "Old talks");
        renamed.StatusCode.ShouldBe(HttpStatusCode.OK);
        await FolderApi.NoContentAsync(me.DeleteAsync($"/api/folders/{folder}"));

        (await events.BeforeMarkerAsync()).ShouldBeEmpty();
        (await DeckSeed.ActivityAsync(me, deck)).Count.ShouldBe(before.Count);
        (await ReadAsync(db => db.Decks.Where(d => d.Id == deck).Select(d => new { d.UpdatedAt, d.Revision }).SingleAsync())).ShouldBe(updatedAt);
    }

    private async Task<T> ReadAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}

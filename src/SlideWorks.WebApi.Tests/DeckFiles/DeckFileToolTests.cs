using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// upload_deck_file, list_deck_files, update_deck_file, remove_deck_file and get_deck's files (SW-569 C4).
[TestFixture]
[CancelAfter(60000)]
public class DeckFileToolTests : DeckFileFixture
{
    [TestCase("full")]
    [TestCase("summary")]
    public async Task GetDeck_WhenASlideHasFiles_ShouldNameThem(string detail)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.pdf", slides = new[] { 2 } }, "one");

        var slides = (await SlideCalls.OkAsync(agent, "get_deck", new { deck, detail })).GetProperty("slides");

        slides[0].TryGetProperty("files", out _).ShouldBeFalse();
        var named = slides[1].GetProperty("files").EnumerateArray().ShouldHaveSingleItem();
        named.GetProperty("file").GetString().ShouldBe(file);
        named.GetProperty("name").GetString().ShouldBe("notes.pdf");
    }

    [Test]
    public async Task Upload_WhenASlideMovesBeforeTheBytes_ShouldGoWithTheSameSlide()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "notes.pdf", slides = new[] { 2 } });
        await SlideCalls.OkAsync(agent, "move_slide", new { deck, slide = 2, to = 1 });

        using var response = await DeckFileAgent.PutAsync(Factory, started, "one");

        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        (await ListedAsync(agent, deck)).Single().GetProperty("slides")[0].GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Update_WhenCalled_ShouldChangeOnlyWhatIsSent()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.pdf", note = "Keep." }, "one");

        var linked = await SlideCalls.OkAsync(agent, "update_deck_file", new { file, slides = new[] { 1 } });
        var renamed = await SlideCalls.OkAsync(agent, "update_deck_file", new { file, name = "handout.pdf" });
        var cleared = await SlideCalls.OkAsync(agent, "update_deck_file", new { file, note = "", slides = Array.Empty<int>() });

        linked.GetRawText().ShouldBe($$"""{"file":"{{file}}","name":"notes.pdf","slides":[1],"note":"Keep."}""");
        renamed.GetRawText().ShouldBe($$"""{"file":"{{file}}","name":"handout.pdf","slides":[1],"note":"Keep."}""");
        cleared.GetRawText().ShouldBe($$"""{"file":"{{file}}","name":"handout.pdf","slides":[],"note":null}""");
        var tools = await ReadDbAsync(db => db.ActivityEntries.Where(e => e.DeckId == deck && e.Summary.StartsWith("files: ") && e.Tool == "update_deck_file").CountAsync());
        tools.ShouldBe(3);
    }

    [Test]
    public async Task Update_WhenGivenASlideList_ShouldReplaceTheListInOneEntry()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await DeckSeed.AddQuoteAsync(agent, deck, "Two");
        await DeckSeed.AddQuoteAsync(agent, deck, "Three");
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.pdf", slides = new[] { 1, 2 } }, "one");
        var before = await EntriesAsync(deck);

        var updated = await SlideCalls.OkAsync(agent, "update_deck_file", new { file, name = "handout.pdf", note = "Take one.", slides = new[] { 2, 3 } });

        updated.GetProperty("slides").EnumerateArray().Select(s => s.GetInt32()).ShouldBe([2, 3]);
        var listed = (await ListedAsync(agent, deck)).Single();
        listed.GetProperty("slides").EnumerateArray().Select(s => s.GetInt32()).ShouldBe([2, 3]);
        listed.GetProperty("name").GetString().ShouldBe("handout.pdf");
        listed.GetProperty("note").GetString().ShouldBe("Take one.");
        (await EntriesAsync(deck)).ShouldBe(before + 1);
    }

    [Test]
    public async Task Update_WhenASlideIsRefused_ShouldLeaveTheNameAlone()
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck, "notes.pdf", slides: [1]);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "update_deck_file", new { file = seeded.Id, name = "handout.pdf", slides = new[] { 1, 90 } });

        error.ShouldBe("slides: no slide 90; the deck has 1");
        var listed = (await ListedAsync(agent, deck)).Single();
        listed.GetProperty("name").GetString().ShouldBe("notes.pdf");
        listed.GetProperty("slides").EnumerateArray().Select(s => s.GetInt32()).ShouldBe([1]);
        (await EntriesAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Remove_WhenCalled_ShouldTakeTheFileOffTheDeck()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.pdf" }, "one");

        var removed = await SlideCalls.OkAsync(agent, "remove_deck_file", new { file });
        var again = await SlideCalls.ErrorAsync(agent, "remove_deck_file", new { file });

        removed.GetRawText().ShouldBe($$"""{"file":"{{file}}","removed":true}""");
        again.ShouldBe("That file is no longer in this deck.");
        (await ListedAsync(agent, deck)).ShouldBeEmpty();
        (await ReadDbAsync(db => db.ActivityEntries.Where(e => e.DeckId == deck && e.Tool == "remove_deck_file").CountAsync())).ShouldBe(1);
    }

    // A listed name is typed by any editor, so no command may be a template the agent fills with it.
    [Test]
    public async Task ToolList_WhenADescriptionGivesACommand_ShouldLeaveNoPlaceForAListedName()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var tools = (await agent.Client.ListToolsAsync())
            .Where(t => t.Name is "upload_deck_file" or "list_deck_files" or "update_deck_file" or "remove_deck_file")
            .ToList();

        tools.Count.ShouldBe(4);
        var texts = tools.SelectMany(t => t.ProtocolTool.InputSchema.GetProperty("properties").EnumerateObject()
            .Select(p => p.Value.GetProperty("description").GetString()!)
            .Prepend(t.Description));
        Regex.Matches(string.Join('\n', texts), "<[^<>]*>").Select(m => m.Value).ShouldBe(["<download_url>"]);
        tools.Single(t => t.Name == "list_deck_files").Description.ShouldContain("curl -o handout.pdf \"<download_url>\"");
    }

    [TestCase("it's.txt", @"'it'\''s.txt'")]
    [TestCase("say \"hi\".txt", "'say \"hi\".txt'")]
    [TestCase("a$(id>pwn).txt", "'a$(id>pwn).txt'")]
    [TestCase("a`id`.txt", "'a`id`.txt'")]
    [TestCase("a;id.txt", "'a;id.txt'")]
    [TestCase("-rf.txt", "./-rf.txt")]
    public async Task Upload_WhenTheNameMeansSomethingToAShell_ShouldQuoteItInTheCurlLine(string name, string word)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var started = await DeckFileAgent.StartAsync(agent, new { deck, name });

        started.GetProperty("curl").GetString().ShouldBe($"curl -T {word} \"{started.GetProperty("upload_url").GetString()}\"");
    }

    [TestCase("upload_deck_file")]
    [TestCase("list_deck_files")]
    [TestCase("update_deck_file")]
    [TestCase("remove_deck_file")]
    public async Task Tools_WhenTheDeckIsSharedForReadingOnly_ShouldSayDeckNotFound(string tool)
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck);
        var reader = TestUser.NewApproved();
        using (var response = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = reader.Email, access = "read" } } }))
        {
            response.IsSuccessStatusCode.ShouldBeTrue();
        }
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, reader);
        object args = tool switch
        {
            "upload_deck_file" => new { deck, name = "a.txt" },
            "list_deck_files" => new { deck },
            _ => new { file = seeded.Id },
        };

        var error = await SlideCalls.ErrorAsync(agent, tool, args);

        // A file id names no deck, so the file is what isn't there.
        error.ShouldBe(tool is "upload_deck_file" or "list_deck_files" ? "Deck not found" : "That file is no longer in this deck.");
    }

    [TestCase("upload_deck_file")]
    [TestCase("update_deck_file")]
    public async Task Tools_WhenASlideNumberIsNotInTheDeck_ShouldSayHowManyThereAre(string tool)
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        object args = tool == "upload_deck_file"
            ? new { deck, name = "a.txt", slides = new[] { 90 } }
            : new { file = seeded.Id, slides = new[] { 90 } };

        var error = await SlideCalls.ErrorAsync(agent, tool, args);

        error.ShouldBe("slides: no slide 90; the deck has 1");
    }

    [Test]
    public async Task Upload_WhenTheNameIsTaken_ShouldSayHowToReplaceIt()
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck, "Notes.pdf");
        Probe.Forget();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "upload_deck_file", new { deck, name = "notes.pdf" });

        error.ShouldBe($"This deck already has Notes.pdf. To replace it, call again with replaces: \"{seeded.Id}\".");
        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Upload_WhenTheDeckIsFull_ShouldSayToRemoveOneButStillReplace()
    {
        var deck = await DeckWithSlideAsync();
        var first = await DeckFileSeed.AddAsync(Factory, deck, "0.txt");
        for (var i = 1; i < DeckFileLimits.FILES_MAX; i++)
        {
            await DeckFileSeed.AddAsync(Factory, deck, $"{i}.txt");
        }
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "upload_deck_file", new { deck, name = "more.txt" });
        var replaced = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "0.txt", replaces = first.Id }, "two");

        error.ShouldBe("This deck has 20 files, which is the most it can hold. Remove one first.");
        replaced.ShouldBe(first.Id);
    }

    private Task<int> EntriesAsync(string deck)
        => ReadDbAsync(db => db.ActivityEntries.CountAsync(e => e.DeckId == deck && e.Summary.StartsWith("files: ")));

    private static async Task<IReadOnlyList<JsonElement>> ListedAsync(McpTestClient agent, string deck)
        => [.. (await SlideCalls.OkAsync(agent, "list_deck_files", new { deck })).GetProperty("files").EnumerateArray()];
}

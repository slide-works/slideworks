using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Pages.Files;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Mcp;

// A page's files as an agent meets them, against the real store: listed by the briefs, read by get_page_file, added by
// upload_page_file and update_page.
[TestFixture]
[CancelAfter(60000)]
public class PageFileToolsTests : PageFileTestBase
{
    private const string SCRIPT = "print('héllo')\n";

    [Test]
    public async Task GetPageFile_WhenAnotherPersonsPageIsPublic_ShouldReadWhatThePlaybookLists()
    {
        var file = await UploadIdAsync(Client, "numbers.py", SCRIPT);
        var page = await CreatePageAsync(Client, file);
        await SetVisibilityAsync(Client, page, "public");
        var shortName = page.GetProperty("shortName").GetString()!;
        await using var mira = await McpTestClient.ConnectAsAsync(Factory, TestUser.Mira, "Claude");

        var brief = McpWire.TextOf(await ReadPlaybookAsync(mira, Id(page)));
        var read = await CallAsync(mira, "get_page_file", new { file });

        brief.ShouldContain("This playbook brings files, listed under Files.");
        brief.ShouldContain($"| {shortName}/numbers.py | {file} | {TestUser.Sam.Name} | 16 B | just now, {TestUser.Sam.Name} via the web |");
        brief.ShouldContain($"· revision 1 · files in {shortName}/ -->");
        McpWire.TextOf(read).ShouldBe(SCRIPT);
        var structured = Structured(read);
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "path", "page", "owner", "lastChanged", "bytes", "sha256", "curl", "expires", "url"]);
        structured.GetProperty("path").GetString().ShouldBe($"{shortName}/numbers.py");
        structured.GetProperty("page").GetString().ShouldBe(shortName);
        structured.GetProperty("owner").GetString().ShouldBe(TestUser.Sam.Name);
        structured.GetProperty("expires").GetString().ShouldBe("in 10 minutes");
        structured.GetProperty("url").GetString().ShouldEndWith("/playbooks/pages/" + Id(page));
        var bytes = await DownloadAsync(structured);
        Convert.ToHexStringLower(SHA256.HashData(bytes)).ShouldBe(structured.GetProperty("sha256").GetString());
        bytes.ShouldBe(Encoding.UTF8.GetBytes(SCRIPT));
    }

    [Test]
    public async Task GetPageFile_WhenThePageIsPrivate_ShouldNotBeFoundByAnother()
    {
        var file = await UploadIdAsync(Client, "numbers.py", SCRIPT);
        await CreatePageAsync(Client, file);
        await using var mira = await McpTestClient.ConnectAsAsync(Factory, TestUser.Mira, "Claude");

        var result = await CallAsync(mira, "get_page_file", new { file });

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("File not found");
    }

    [Test]
    public async Task GetPageFile_WhenTheFileIsOnNoPageYet_ShouldSayToSaveIt()
    {
        var file = await UploadIdAsync(Client, "numbers.py", SCRIPT);
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var result = await CallAsync(sam, "get_page_file", new { file });

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("That file isn't saved to a page yet. Save it with update_page, giving files.");
    }

    // The size is in characters: 50,000 two-byte ones are still text, one more is not.
    [TestCase('é', 50_000, null)]
    [TestCase('a', 50_001, "This file is over 50,000 characters, so it comes by curl only.")]
    [TestCase('\0', 4, "This file isn't text, so it comes by curl only.")]
    public async Task GetPageFile_WhenTooLongOrNotText_ShouldComeByCurlOnly(char character, int count, string? words)
    {
        var content = new string(character, count);
        var file = await UploadIdAsync(Client, "data.txt", content);
        await CreatePageAsync(Client, file);
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var read = await CallAsync(sam, "get_page_file", new { file });

        var curl = Structured(read).GetProperty("curl").GetString()!;
        McpWire.TextOf(read).ShouldBe(words is null ? content : $"{words} Run:\n\n{curl}");
        (await DownloadAsync(Structured(read))).ShouldBe(Encoding.UTF8.GetBytes(content));
    }

    [Test]
    public async Task GetPlaybook_WhenTwoPagesShareAShortName_ShouldNumberTheSecondFolder()
    {
        var shortName = Short();
        using var mira = ClientFor(TestUser.Mira);
        var first = await MakePageAsync(Client, shortName, await UploadIdAsync(Client, "data.csv"));
        var second = await MakePageAsync(mira, shortName, await UploadIdAsync(mira, "data.csv"));
        await SetVisibilityAsync(Client, first, "public");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Mira, "Claude");

        var brief = McpWire.TextOf(await ReadPlaybookAsync(agent, Id(first), Id(second), Id(first)));

        brief.ShouldContain($"| {shortName}/data.csv | {FileIds(first)[0]} | {TestUser.Sam.Name} |");
        brief.ShouldContain($"| {shortName}-2/data.csv | {FileIds(second)[0]} | yours |");
        brief.Split("data.csv |").Length.ShouldBe(3);
        brief.ShouldContain($"· yours · revision 1 · files in {shortName}-2/ -->");
        brief.ShouldContain("save those files at the path in this table");
    }

    [Test]
    public async Task GetPlaybook_WhenAPartIsMissing_ShouldNotListItsFiles()
    {
        var page = await CreatePageAsync(Client, await UploadIdAsync(Client, "secret.py"));
        await SetVisibilityAsync(Client, page, "public");
        await using var mira = await McpTestClient.ConnectAsAsync(Factory, TestUser.Mira, "Claude");
        var playbook = await CreatePlaybookAsync(mira, Id(page));
        await SetVisibilityAsync(Client, page, "private");

        var brief = McpWire.TextOf(await CallAsync(mira, "get_playbook", new { playbook }));

        brief.ShouldContain("This part is missing:");
        brief.ShouldNotContain("secret.py");
        brief.ShouldNotContain("## Files");
        brief.ShouldNotContain("get_page_file");
    }

    [Test]
    public async Task UpdatePage_WhenGivenAnUploadedFile_ShouldSaveItAndKeepItWhenFilesAreLeftOut()
    {
        var page = await CreatePageAsync(Client);
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var started = Structured(await CallAsync(sam, "upload_page_file", new { page = Id(page), filename = "numbers.py" }));
        var url = started.GetProperty("upload_url").GetString()!;
        started.GetProperty("curl").GetString().ShouldBe($"curl -T numbers.py \"{url}\"");
        using var anonymous = Factory.CreateClient();
        using var put = await anonymous.PutAsync(new Uri(url).PathAndQuery, new StringContent(SCRIPT));
        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        var file = Id(JsonDocument.Parse(await put.Content.ReadAsStringAsync()).RootElement);

        var saved = Structured(await CallAsync(sam, "update_page", new { page = Id(page), files = new[] { file } }));
        saved.GetProperty("revision").GetInt64().ShouldBe(2);
        await CallAsync(sam, "update_page", new { page = Id(page), text = "Changed." });
        var read = Structured(await CallAsync(sam, "get_page", new { page = Id(page) })).GetProperty("page");

        var entry = read.GetProperty("files").EnumerateArray().Single();
        entry.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "path", "bytes", "isText", "sha256", "lastChanged"]);
        entry.GetProperty("id").GetString().ShouldBe(file);
        entry.GetProperty("path").GetString().ShouldBe($"{page.GetProperty("shortName").GetString()}/numbers.py");
        var tried = await CallAsync(sam, "try_page", new { page = Id(page) });
        Structured(tried).GetProperty("files").EnumerateArray().Single().GetProperty("id").GetString().ShouldBe(file);
        McpWire.TextOf(tried).ShouldContain($"/numbers.py | {file} | yours |");
        var listed = Structured(await CallAsync(sam, "list_pages", new { query = page.GetProperty("shortName").GetString() }));
        listed.GetProperty("pages")[0].GetProperty("files").GetInt32().ShouldBe(1);

        await CallAsync(sam, "update_page", new { page = Id(page), files = Array.Empty<string>() });
        Structured(await CallAsync(sam, "get_page", new { page = Id(page) })).GetProperty("page").TryGetProperty("files", out _).ShouldBeFalse();
    }

    [Test]
    public async Task ListPlaybooks_WhenItsPagesBringFiles_ShouldCountThem()
    {
        var page = await CreatePageAsync(Client, await UploadIdAsync(Client, "a.py"), await UploadIdAsync(Client, "b.py"));
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var playbook = await CreatePlaybookAsync(sam, Id(page));

        var listed = Structured(await CallAsync(sam, "list_playbooks", new { }));

        listed.GetProperty("playbooks").EnumerateArray().Single(p => p.GetProperty("id").GetString() == playbook)
            .GetProperty("files").GetInt32().ShouldBe(2);
    }

    // A file's name is someone else's words: it must stay one word of the shell and one cell of the table.
    [TestCase("say \"hi\".py", "'say \"hi\".py'", "say \"hi\".py", "")]
    [TestCase("$(whoami).sh", "'$(whoami).sh'", "$(whoami).sh", "")]
    [TestCase("it's.txt", "'it'\\''s.txt'", "it's.txt", "")]
    [TestCase("-rf", "./-rf", "-rf", "")]
    [TestCase("a|b.csv", "'a|b.csv'", "a\\|b.csv", "")]
    [TestCase("data[1].csv", "'data[1].csv'", "data[1].csv", "-g ")]
    public async Task CurlLines_WhenTheNameIsHostile_ShouldQuoteIt(string name, string quoted, string cell, string flags)
    {
        var file = await UploadIdAsync(Client, name);
        var page = await CreatePageAsync(Client, file);
        var shortName = page.GetProperty("shortName").GetString()!;
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var upload = Structured(await CallAsync(sam, "upload_page_file", new { page = Id(page), filename = name }));
        var download = Structured(await CallAsync(sam, "get_page_file", new { file }));
        var brief = McpWire.TextOf(await CallAsync(sam, "try_page", new { page = Id(page) }));

        upload.GetProperty("curl").GetString().ShouldBe($"curl {flags}-T {quoted} \"{upload.GetProperty("upload_url").GetString()}\"");
        var path = name == "-rf" ? $"{shortName}/-rf" : $"'{shortName}/{quoted.Trim('\'')}'";
        download.GetProperty("curl").GetString()!.ShouldStartWith($"curl --create-dirs -o {path} \"");
        brief.ShouldContain($"| {shortName}/{cell} | {file} |");
    }

    private static async Task<JsonElement> MakePageAsync(HttpClient client, string shortName, string file)
    {
        using var response = await client.PostAsJsonAsync("/api/pages", Form(shortName, [file]));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
    }

    private async Task<string> CreatePlaybookAsync(McpTestClient agent, params string[] parts)
    {
        var created = Structured(await CallAsync(agent, "create_playbook", new { name = "Release update", shortName = Short(), purpose = "Releases.", prompt = "", inputs = Array.Empty<object>(), parts }));
        return created.GetProperty("playbook").GetString()!;
    }

    private async Task<JsonElement> ReadPlaybookAsync(McpTestClient agent, params string[] parts)
        => await CallAsync(agent, "get_playbook", new { playbook = await CreatePlaybookAsync(agent, parts) });

    private Task<JsonElement> CallAsync(McpTestClient agent, string tool, object arguments)
        => McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, JsonSerializer.Serialize(arguments));

    // What the curl line does: a GET with no sign-in.
    private async Task<byte[]> DownloadAsync(JsonElement result)
    {
        var curl = result.GetProperty("curl").GetString()!;
        var url = curl[(curl.LastIndexOf(" \"", StringComparison.Ordinal) + 2)..^1];
        using var anonymous = Factory.CreateClient();
        return await anonymous.GetByteArrayAsync(new Uri(url).PathAndQuery);
    }

    private static JsonElement Structured(JsonElement result)
    {
        (result.TryGetProperty("isError", out var flag) && flag.GetBoolean()).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent");
    }
}

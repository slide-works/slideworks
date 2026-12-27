using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.Guards;

// Who may see a deck is decided by IDeckAccess and IDeckSources, which count its parent (SW-1922 C2). A production file
// that reads a deck's viewer or team lists, or compares a deck's Sharing, sees the deck alone, so it fails here by name
// unless it is on the list. The lists of templates, playbooks and pages aren't covered. It reads text, so a level first
// copied to a variable (var level = deck.Sharing; then if (level == ...)) isn't caught.
[TestFixture]
public class DeckAccessGuardTests
{
    private static readonly Regex _shareRead = new(
        @"\bDeckViewers\b|\bDeckGroupGrants\b|\bSet<(DeckViewer|DeckGroupGrant)>"
        + @"|\.Sharing\s*(==|!=|<|>|is\b|switch\b|\.Equals\b)"
        // A "<" or ">" before it, but not the arrow of a lambda or a generic type in a namespace called Sharing.
        + @"|((?<![=\-<>])[<>]=?)\s*(\(\w+\))?(\w+[?!]?\.)+Sharing\b(?!\.)"
        + @"|\bContains\(\s*(\w+[?!]?\.)+Sharing\b(?!\.)"
        + @"|(==|!=)\s*(\w+[?!]?\.)+Sharing\b(?!\.)"
        + @"|\bswitch\s*\(\s*(\w+[?!]?\.)+Sharing\s*\)"
        + @"|\bSharing\s*:\s*(not\s+)?DeckSharing\.",
        RegexOptions.CultureInvariant);

    // A name ending in "/" is a folder.
    private static readonly string[] _mayRead =
    [
        "Migrations/",
        "Data/AppDbContext.cs",
        // The two that decide.
        "Features/Sharing/DeckAccess.cs",
        "Features/Sharing/Sources/",
        // Reads and writes a deck's own lists for its sharing dialog.
        "Features/Sharing/SharingService.cs",
        // Compare DeckForRender.Sharing, which is already the level of the deck's reach.
        "Features/Render/RenderViews.cs",
        "Infrastructure/Rendering/CachingCardRenderer.cs",
        // TODO: move to IDeckSources.
        "Features/Decks/DeckQueries.cs",
        "Features/Sharing/Lists/ShareList.cs",
        "Features/Render/LinkDecks.cs",
        "Features/Join/GuestViews.cs",
        "Features/Templates/Assets/TemplateAssets.cs",
    ];

    [Test]
    public void ShareTables_ShouldBeReadOnlyByTheFilesOnTheList()
    {
        var root = ProductionSource.WebApiDirectory();
        var files = ProductionSource.Matching(["**/*.cs"]);

        // The scan finds the files that are meant to read them, so an empty answer below means something.
        Offenders(root, files, mayRead: []).ShouldContain("Features/Sharing/DeckAccess.cs");
        Offenders(root, files, _mayRead).ShouldBeEmpty("decide who may see a deck through IDeckAccess or IDeckSources");
    }

    [TestCase("var named = await db.DeckViewers.AnyAsync(v => v.DeckId == id && v.Email == email);")]
    [TestCase("var teams = from grant in db.DeckGroupGrants where grant.DeckId == id select grant;")]
    [TestCase("var rows = db.Set<DeckViewer>().AsNoTracking();")]
    [TestCase("if (deck.Sharing == DeckSharing.Link) { return true; }")]
    [TestCase("if (deck.Sharing != DeckSharing.Private) { return true; }")]
    [TestCase("if (deck.Sharing is DeckSharing.Named or DeckSharing.Link) { return true; }")]
    [TestCase("if (DeckSharing.Link == deck.Sharing) { return true; }")]
    [TestCase("var open = deck.Sharing switch { DeckSharing.Link => true, _ => false };")]
    [TestCase("switch (deck.Sharing)")]
    [TestCase("if (deck is { Sharing: DeckSharing.Link }) { return true; }")]
    [TestCase("if (deck.Sharing.Equals(DeckSharing.Link)) { return true; }")]
    [TestCase("if (deck.Sharing > DeckSharing.Private) { return true; }")]
    [TestCase("if (deck.Sharing >= DeckSharing.Link) { return true; }")]
    [TestCase("if (DeckSharing.Private < deck.Sharing) { return true; }")]
    [TestCase("if (0 <= (int)deck.Sharing) { return true; }")]
    [TestCase("if (open.Contains(deck.Sharing)) { return true; }")]
    [TestCase("var shared = db.Decks.Where(d => levels.Contains(d.Sharing));")]
    public void Guard_WhenAFileReadsTheShareTables_ShouldFail(string line)
    {
        var directory = Directory.CreateTempSubdirectory("share-guard").FullName;
        var planted = Path.Combine(directory, "Planted.cs");
        File.WriteAllText(planted, line);

        var offenders = Offenders(directory, [planted], _mayRead);
        Directory.Delete(directory, recursive: true);

        offenders.ShouldBe(["Planted.cs"], line);
    }

    [TestCase("var level = deck.Sharing;")]
    [TestCase("return SharingSummary.From(deck.Sharing, viewerCount, teamCount);")]
    [TestCase("db.Decks.Where(d => d.Id == id).ExecuteUpdateAsync(set => set.SetProperty(d => d.Sharing, to));")]
    [TestCase("if (record.Access == DeckSharing.Private) { return false; }")]
    [TestCase("var rows = await db.PagePersonGrants.ToListAsync();")]
    [TestCase("var levels = decks.Select(d => d.Sharing);")]
    [TestCase("ILogger<Features.Sharing.SharingService> logger;")]
    [TestCase("if (update.Everyone == Features.Sharing.DeckViewerAccess.Write) { return; }")]
    public void Guard_WhenALineDecidesNothing_ShouldPass(string line)
    {
        _shareRead.IsMatch(line).ShouldBeFalse(line);
    }

    private static List<string> Offenders(string root, IReadOnlyList<string> files, string[] mayRead)
        => files
            .Select(file => (File: file, Name: Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/')))
            .Where(f => !mayRead.Any(allowed => allowed.EndsWith('/') ? f.Name.StartsWith(allowed, StringComparison.Ordinal) : f.Name == allowed))
            .Where(f => _shareRead.IsMatch(File.ReadAllText(f.File)))
            .Select(f => f.Name)
            .ToList();
}

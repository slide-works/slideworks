using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.Guards;

// Which deck is inside which changes only under C1's locks, so only these files may write Deck.ParentId and
// Deck.DeletedWithId: Features/Decks/Families, and deleting and restoring a deck.
[TestFixture]
public class DeckFamilyGuardTests
{
    // An assignment or an object initializer, or ExecuteUpdate's SetProperty. A comparison and a lambda aren't writes.
    private static readonly Regex _writes = new(
        @"\b(ParentId|DeletedWithId)\s*(\?\?)?=(?![=>])|SetProperty\(\s*\(?\s*\w+\s*\)?\s*=>\s*\w+\.(ParentId|DeletedWithId)\b",
        RegexOptions.CultureInvariant);

    [TestCase("deck.ParentId = target;", true)]
    [TestCase("new Deck { DeletedWithId = id }", true)]
    [TestCase("deck.ParentId ??= id;", true)]
    [TestCase("set.SetProperty(d => d.ParentId, (string?)null)", true)]
    [TestCase("d => d.ParentId == id", false)]
    [TestCase("var parentId = d.ParentId;", false)]
    [TestCase("HiddenParentId = null", false)]
    [TestCase("public string? ParentId { get; set; }", false)]
    public void Pattern_ShouldMatchWritesOnly(string source, bool isWrite)
    {
        _writes.IsMatch(source).ShouldBe(isWrite);
    }

    [Test]
    public void ParentIdAndDeletedWithId_ShouldBeWrittenOnlyByTheFamiliesAndByDeleteAndRestore()
    {
        var root = ProductionSource.WebApiDirectory();
        // A skipped folder that has moved would be read after all, or leave a skip that hides nothing.
        string[] skipped = ["Migrations/", "bin/"];
        skipped.ShouldAllBe(folder => Directory.Exists(Path.Combine(root, folder)));
        var writers = ProductionSource.Files(string.Empty)
            .Select(file => Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/'))
            .Where(file => !skipped.Any(folder => file.StartsWith(folder, StringComparison.Ordinal)))
            .Where(file => _writes.IsMatch(File.ReadAllText(Path.Combine(root, file))))
            .ToList();

        writers.ShouldContain("Features/Decks/Families/DeckFamilies.cs");
        writers.Where(file => !file.StartsWith("Features/Decks/Families/", StringComparison.Ordinal)
                && file is not "Features/Decks/DeckDeletion.cs" and not "Features/Decks/DeckRecovery.cs")
            .ShouldBeEmpty();
    }
}

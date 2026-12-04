using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.Guards;

// The translation engine's rows (SW-943 K8: TranslationEngineSettings and TranslationPairOverrides; also the hosted models and
// the caption debug switch) are written only under
// Features/TranslationEngine, and never hard-deleted anywhere: removing an override sets RemovedAt. A line elsewhere that
// makes a row, adds, attaches, updates or removes one through EF, bulk-updates or deletes the table, or writes it in raw SQL
// fails here by naming the file. The model configuration and the migrations are the only other files that name the tables.
// Tests write rows from the test project, which isn't production source.
[TestFixture]
public class TranslationEngineDataGuardTests
{
    private const string ROWS = @"(TranslationEngineSettingsRow|TranslationPairOverrideRow|TranslationHostedModelRow|TranslationDebugSettingsRow)";
    private const string TABLES = @"(TranslationEngineSettings|TranslationPairOverrides|TranslationHostedModels|TranslationDebugSettings)";
    private const string SETS = @"\b(" + TABLES + @"|Set<" + ROWS + @">\(\))";

    private static readonly Regex _write = new(
        @"new\s+" + ROWS + @"\b"
        + @"|" + SETS + @"[^;]*?\.\s*(Add|AddRange|AddAsync|AddRangeAsync|Attach|AttachRange|Update|UpdateRange|Remove|RemoveRange|ExecuteUpdate|ExecuteUpdateAsync|ExecuteDelete|ExecuteDeleteAsync)\b"
        + @"|\b(INSERT\s+(OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+[\\""]*" + TABLES + @"\b",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    private static readonly Regex _hardDelete = new(
        SETS + @"[^;]*?\.\s*(Remove|RemoveRange|ExecuteDelete|ExecuteDeleteAsync)\b"
        + @"|\bDELETE\s+FROM\s+[\\""]*" + TABLES + @"\b",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    private static readonly string[] _mayWrite = ["Features/TranslationEngine/", "Migrations/", "Data/AppDbContext.cs"];

    private const string OUTSIDE_ENGINE = "Features/Translations/TranslationWrites.cs";
    private const string INSIDE_ENGINE = "Features/TranslationEngine/EngineSettings.cs";

    [Test]
    public void ProductionSource_WhenScanned_ShouldWriteEngineRowsOnlyUnderTranslationEngine()
    {
        var root = ProductionSource.WebApiDirectory();
        var files = ProductionSource.Matching(["**/*.cs"]);

        files.ShouldNotBeEmpty();
        files.Where(file => FailsGuard(Relative(root, file), File.ReadAllText(file))).Select(file => Relative(root, file)).ShouldBeEmpty();
    }

    // The guard's own patterns, so a typo in them can't turn the rule above into one that passes on anything.
    [TestCase("var row = new TranslationPairOverrideRow { Id = id, LangA = \"en\", LangB = \"th\", ModelId = \"hy-mt2\" };")]
    [TestCase("var row = new TranslationEngineSettingsRow { DefaultModelId = \"hy-mt2\" };")]
    [TestCase("db.TranslationPairOverrides.Add(row);")]
    [TestCase("var row = new TranslationHostedModelRow { Id = id, DisplayName = name, RemoteModel = remote, LanguagesJson = json };")]
    [TestCase("db.TranslationHostedModels.Add(row);")]
    [TestCase("db.TranslationDebugSettings.Add(new TranslationDebugSettingsRow { CaptionDebug = true });")]
    [TestCase("await db.TranslationEngineSettings.AddAsync(row, cancellationToken);")]
    [TestCase("db.Set<TranslationPairOverrideRow>().Update(row);")]
    [TestCase("db.TranslationEngineSettings.Attach(row);")]
    [TestCase("await db.TranslationPairOverrides.Where(p => p.Id == id).ExecuteUpdateAsync(set => set.SetProperty(p => p.ModelId, model));")]
    [TestCase("await db.TranslationEngineSettings.ExecuteUpdateAsync(set => set.SetProperty(s => s.DefaultModelId, model));")]
    [TestCase("await db.Database.ExecuteSqlAsync($\"INSERT INTO \\\"TranslationPairOverrides\\\" (\\\"Id\\\") VALUES ({id})\");")]
    [TestCase("await db.Database.ExecuteSqlRawAsync(\"UPDATE TranslationEngineSettings SET DefaultModelId = 'x'\");")]
    [TestCase("await db.Database.ExecuteSqlRawAsync(\"insert or replace into TranslationEngineSettings values (1)\");")]
    public void TranslationRows_WhenWrittenOutsideEngine_ShouldFailGuard(string line)
    {
        FailsGuard(OUTSIDE_ENGINE, line).ShouldBeTrue(line);
    }

    [TestCase("var row = new TranslationPairOverrideRow { Id = id, LangA = \"en\", LangB = \"th\", ModelId = \"hy-mt2\" };")]
    [TestCase("db.TranslationPairOverrides.Add(row);")]
    [TestCase("await db.TranslationPairOverrides.Where(p => p.Id == id).ExecuteUpdateAsync(set => set.SetProperty(p => p.RemovedAt, now));")]
    [TestCase("await db.Database.ExecuteSqlRawAsync(\"UPDATE TranslationEngineSettings SET DefaultModelId = 'x'\");")]
    public void TranslationRows_WhenWrittenInsideEngine_ShouldPassGuard(string line)
    {
        FailsGuard(INSIDE_ENGINE, line).ShouldBeFalse(line);
    }

    [TestCase("db.TranslationPairOverrides.Remove(row);")]
    [TestCase("await db.TranslationHostedModels.Where(m => m.Id == id).ExecuteDeleteAsync(cancellationToken);")]
    [TestCase("db.Set<TranslationPairOverrideRow>().RemoveRange(rows);")]
    [TestCase("await db.TranslationPairOverrides.Where(p => p.LangA == a).ExecuteDeleteAsync(cancellationToken);")]
    [TestCase("await db.TranslationEngineSettings.ExecuteDeleteAsync();")]
    [TestCase("await db.Database.ExecuteSqlAsync($\"DELETE FROM \\\"TranslationPairOverrides\\\" WHERE \\\"Id\\\" = {id}\");")]
    public void TranslationRows_WhenHardDeletedInsideEngine_ShouldFailGuard(string line)
    {
        FailsGuard(INSIDE_ENGINE, line).ShouldBeTrue(line);
    }

    [TestCase("var live = await db.TranslationPairOverrides.AsNoTracking().Where(p => p.RemovedAt == null).ToListAsync(cancellationToken);")]
    [TestCase("var settings = await db.TranslationEngineSettings.AsNoTracking().SingleOrDefaultAsync(cancellationToken);")]
    [TestCase("public DbSet<TranslationPairOverrideRow> TranslationPairOverrides => Set<TranslationPairOverrideRow>();")]
    public void TranslationRows_WhenOnlyReadOutsideEngine_ShouldPassGuard(string line)
    {
        FailsGuard(OUTSIDE_ENGINE, line).ShouldBeFalse(line);
    }

    private static bool FailsGuard(string relative, string text)
    {
        var mayWrite = _mayWrite.Any(allowed => relative.StartsWith(allowed, StringComparison.Ordinal));
        var mayDelete = relative.StartsWith("Migrations/", StringComparison.Ordinal);
        return (!mayWrite && _write.IsMatch(text)) || (!mayDelete && _hardDelete.IsMatch(text));
    }

    private static string Relative(string root, string file) => Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/');
}

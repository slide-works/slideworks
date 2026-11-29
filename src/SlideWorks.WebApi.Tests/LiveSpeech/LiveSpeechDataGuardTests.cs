using System.Text.RegularExpressions;
using SlideWorks.WebApi.Tests.Guards;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The live speech rows (L8: SpeechModels, CaptionLines, CaptionDeliveries, DevicePairingCodes) are written only under
// Features/LiveSpeech and Realtime/Captions, and never hard-deleted anywhere: removing a model sets RemovedAt. A line elsewhere
// that makes a row, adds, attaches, updates or removes one through EF, bulk-updates or deletes the table, or writes it in raw SQL
// fails here by naming the file. The model configuration and the migrations are the only other files that name the tables.
[TestFixture]
public class LiveSpeechDataGuardTests
{
    private const string ROWS = @"(SpeechModelRow|CaptionLineRow|CaptionDeliveryRow|DevicePairingCodeRow)";
    private const string TABLES = @"(SpeechModels|CaptionLines|CaptionDeliveries|DevicePairingCodes)";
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

    // A hard delete that doesn't name a DbSet (db.Remove(row), db.RemoveRange(rows), an Entry set to Deleted, ExecuteDelete on a
    // variable). It counts when the same file also names a live speech row type or table, wherever the file is.
    private static readonly Regex _unnamedDelete = new(
        @"\.\s*(Remove|RemoveRange|ExecuteDelete|ExecuteDeleteAsync)\s*(<[^>]*>)?\s*\(|=\s*([A-Za-z_][\w.]*\.)?EntityState\.Deleted\b",
        RegexOptions.CultureInvariant);

    private static readonly Regex _namesLiveSpeech = new(@"\b(" + ROWS.Trim('(', ')') + "|" + TABLES.Trim('(', ')') + @")\b", RegexOptions.CultureInvariant);

    private static readonly string[] _mayWrite = ["Features/LiveSpeech/", "Realtime/Captions/", "Migrations/"];

    private const string OUTSIDE = "Features/Translations/TranslationWrites.cs";
    private const string INSIDE_LIVE_SPEECH = "Features/LiveSpeech/SpeechModels.cs";

    private const string INSIDE_CAPTIONS = "Realtime/Captions/CaptionRecorder.cs";

    [Test]
    public void ProductionSource_WhenScanned_ShouldWriteLiveSpeechRowsOnlyUnderLiveSpeechAndCaptions()
    {
        var root = ProductionSource.WebApiDirectory();
        var files = ProductionSource.Matching(["**/*.cs"]);

        files.ShouldNotBeEmpty();
        files.Where(file => FailsGuard(Relative(root, file), File.ReadAllText(file))).Select(file => Relative(root, file)).ShouldBeEmpty();
    }

    // The guard's own patterns, so a typo in them can't turn the rule above into one that passes on anything.
    [TestCase("var row = new SpeechModelRow { Id = id, Purpose = \"stt\", Engine = \"sherpa-onnx\", ModelType = \"x\", LanguagesJson = \"[]\", FilesJson = \"[]\" };")]
    [TestCase("var row = new CaptionLineRow { Id = id, DeckId = deck, Lang = \"en\", SttModelId = \"m\" };")]
    [TestCase("var row = new CaptionDeliveryRow { Id = id, Lang = \"en\" };")]
    [TestCase("var row = new DevicePairingCodeRow { Id = id, CodeHash = hash };")]
    [TestCase("db.SpeechModels.Add(row);")]
    [TestCase("await db.CaptionLines.AddAsync(row, cancellationToken);")]
    [TestCase("db.Set<CaptionDeliveryRow>().Update(row);")]
    [TestCase("db.DevicePairingCodes.Attach(row);")]
    [TestCase("await db.DevicePairingCodes.Where(c => c.Id == id).ExecuteUpdateAsync(set => set.SetProperty(c => c.UsedAt, now));")]
    [TestCase("await db.Database.ExecuteSqlAsync($\"INSERT INTO \\\"CaptionLines\\\" (\\\"Id\\\") VALUES ({id})\");")]
    [TestCase("await db.Database.ExecuteSqlRawAsync(\"UPDATE SpeechModels SET Active = 1\");")]
    public void LiveSpeechRows_WhenWrittenOutside_ShouldFailGuard(string line)
    {
        FailsGuard(OUTSIDE, line).ShouldBeTrue(line);
    }

    [TestCase("var row = new SpeechModelRow { Id = id, Purpose = \"stt\", Engine = \"sherpa-onnx\", ModelType = \"x\", LanguagesJson = \"[]\", FilesJson = \"[]\" };")]
    [TestCase("db.SpeechModels.Add(row);")]
    [TestCase("await db.SpeechModels.Where(m => m.Id == id).ExecuteUpdateAsync(set => set.SetProperty(m => m.RemovedAt, now));")]
    public void LiveSpeechRows_WhenWrittenInsideLiveSpeech_ShouldPassGuard(string line)
    {
        FailsGuard(INSIDE_LIVE_SPEECH, line).ShouldBeFalse(line);
    }

    [TestCase("var row = new CaptionLineRow { Id = id, DeckId = deck, Lang = \"en\", SttModelId = \"m\" };")]
    [TestCase("db.CaptionDeliveries.Add(row);")]
    public void CaptionRows_WhenWrittenInsideCaptions_ShouldPassGuard(string line)
    {
        FailsGuard(INSIDE_CAPTIONS, line).ShouldBeFalse(line);
    }

    [TestCase("db.SpeechModels.Remove(row);")]
    [TestCase("db.Set<CaptionLineRow>().RemoveRange(rows);")]
    [TestCase("await db.CaptionDeliveries.Where(d => d.Lang == lang).ExecuteDeleteAsync(cancellationToken);")]
    [TestCase("await db.Database.ExecuteSqlAsync($\"DELETE FROM \\\"DevicePairingCodes\\\" WHERE \\\"Id\\\" = {id}\");")]
    public void LiveSpeechRows_WhenHardDeletedInsideLiveSpeech_ShouldFailGuard(string line)
    {
        FailsGuard(INSIDE_LIVE_SPEECH, line).ShouldBeTrue(line);
    }

    [TestCase("CaptionLineRow row = Find(id); db.Remove(row);")]
    [TestCase("List<CaptionDeliveryRow> rows = Find(id); db.RemoveRange(rows);")]
    [TestCase("DevicePairingCodeRow row = Find(id); db.Entry(row).State = EntityState.Deleted;")]
    [TestCase("IQueryable<SpeechModelRow> rows = Query(); await rows.ExecuteDeleteAsync(cancellationToken);")]
    [TestCase("IQueryable<CaptionLineRow> rows = Query(); rows.ExecuteDelete();")]
    [TestCase("CaptionLineRow row = Find(id); db.Remove<CaptionLineRow>(row);")]
    [TestCase("IQueryable<SpeechModelRow> rows = Query(); await rows.ExecuteDeleteAsync<SpeechModelRow>(cancellationToken);")]
    [TestCase("DevicePairingCodeRow row = Find(id); db.Entry(row).State = Microsoft.EntityFrameworkCore.EntityState.Deleted;")]
    public void LiveSpeechRows_WhenHardDeletedWithoutNamingASet_ShouldFailGuardAnywhere(string line)
    {
        FailsGuard(INSIDE_LIVE_SPEECH, line).ShouldBeTrue(line);
        FailsGuard(INSIDE_CAPTIONS, line).ShouldBeTrue(line);
        FailsGuard(OUTSIDE, line).ShouldBeTrue(line);
        FailsGuard("Migrations/20261129_LiveSpeech.cs", line).ShouldBeFalse(line);
    }

    // The context names the rows only as DbSets and in their configuration; it has no blanket right to write or delete them.
    [TestCase("db.SpeechModels.Add(row);")]
    public void LiveSpeechRows_WhenWrittenInTheDbContext_ShouldFailGuard(string line)
    {
        FailsGuard("Data/AppDbContext.cs", line).ShouldBeTrue(line);
    }

    [TestCase("var models = await db.SpeechModels.AsNoTracking().Where(m => m.RemovedAt == null).ToListAsync(cancellationToken);")]
    [TestCase("public DbSet<CaptionLineRow> CaptionLines => Set<CaptionLineRow>();")]
    public void LiveSpeechRows_WhenOnlyReadOutside_ShouldPassGuard(string line)
    {
        FailsGuard(OUTSIDE, line).ShouldBeFalse(line);
    }

    private static bool FailsGuard(string relative, string text)
    {
        var mayWrite = _mayWrite.Any(allowed => relative.StartsWith(allowed, StringComparison.Ordinal));
        var mayDelete = relative.StartsWith("Migrations/", StringComparison.Ordinal);
        var unnamed = _unnamedDelete.IsMatch(text) && _namesLiveSpeech.IsMatch(text);
        return (!mayWrite && _write.IsMatch(text)) || (!mayDelete && (_hardDelete.IsMatch(text) || unnamed));
    }

    private static string Relative(string root, string file) => Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/');
}

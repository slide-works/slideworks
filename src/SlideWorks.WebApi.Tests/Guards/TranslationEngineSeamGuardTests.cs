using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.Guards;

// The engine's inner seams (SW-943 K3, K5, K7) are named only inside Features/TranslationEngine/: IModelCaller,
// IEngineSettings and IModelHealth. Everything else asks ITranslator (or ILanguageDetector), so routing, health and
// metrics can't be skipped.
[TestFixture]
public partial class TranslationEngineSeamGuardTests
{
    private const string ENGINE = "Features/TranslationEngine/";

    [Test]
    public void Seams_WhenProductionCodeOutsideEngine_ShouldNotNameThem()
    {
        var root = ProductionSource.WebApiDirectory();
        var files = ProductionSource.Matching(["**/*.cs"])
            .Select(file => Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/'))
            .ToList();
        var engine = files.Where(file => file.StartsWith(ENGINE, StringComparison.Ordinal)).ToList();

        var naming = files.Except(engine, StringComparer.Ordinal).Where(file => NamesASeam(File.ReadAllLines(Path.Combine(root, file)))).ToList();

        engine.ShouldContain($"{ENGINE}IModelCaller.cs");
        naming.ShouldBeEmpty();
    }

    [TestCase("public class LiveSubtitles(IModelCaller models)")]
    [TestCase("    IEngineSettings settings,")]
    [TestCase("var down = provider.GetRequiredService<IModelHealth>(); // ask the poller")]
    public void ModelCaller_WhenInjectedOutsideEngine_ShouldFailGuard(string line)
    {
        NamesASeam([line]).ShouldBeTrue();
    }

    [TestCase("// Never inject IModelCaller here: ask ITranslator.")]
    [TestCase("public class LiveSubtitles(ITranslator translator)")]
    [TestCase("public class LiveSubtitles(IModelCallerOptions options)")]
    public void Guard_WhenOnlyACommentOrAnotherNameMentionsASeam_ShouldNotFlagIt(string line)
    {
        NamesASeam([line]).ShouldBeFalse();
    }

    // A comment line (one that starts with // after its indent) does not count.
    private static bool NamesASeam(IEnumerable<string> lines)
        => lines.Any(line => !line.TrimStart().StartsWith("//", StringComparison.Ordinal) && Seam().IsMatch(line));

    [GeneratedRegex(@"\b(IModelCaller|IEngineSettings|IModelHealth)\b", RegexOptions.CultureInvariant)]
    private static partial Regex Seam();
}

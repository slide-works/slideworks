using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Images;

// The text of contracts/image-guide.md against what is built: the 17 kinds, the slot sizes and the byte limit. No server needed.
[TestFixture]
public partial class ImageGuideTextTests
{
    private const int MAX_BYTES = 9000;

    [Test]
    public async Task Guide_WhenMeasured_ShouldBeUnderNineThousandBytes()
    {
        var bytes = Encoding.UTF8.GetByteCount(await GuideAsync());

        bytes.ShouldBeLessThan(MAX_BYTES);
    }

    [Test]
    public async Task Guide_WhenItNamesPictureKinds_ShouldNameExactlyTheSeventeen()
    {
        var table = (await GuideAsync()).Split("## 2.")[1].Split("## 3.")[0];
        var named = table.Split('\n')
            .Where(line => line.StartsWith("| ", StringComparison.Ordinal))
            .Select(line => line.Split('|')[2])
            .SelectMany(cell => BackTicked().Matches(cell).Select(m => m.Groups[1].Value))
            .ToList();

        named.Order(StringComparer.Ordinal).ShouldBe(PictureKinds.Names.Order(StringComparer.Ordinal));
    }

    [Test]
    public void Kinds_WhenTheServerLooksThemUp_ShouldEachHaveAnEmbeddedFile()
    {
        var texts = new EmbeddedPictureTexts();

        var missing = PictureKinds.Names.Where(kind => string.IsNullOrWhiteSpace(texts.TextOf(kind))).ToList();

        missing.ShouldBeEmpty();
    }

    [Test]
    public void Kinds_WhenTheFilesAreListed_ShouldBeTheSeventeenAndNoOther()
    {
        var files = Directory.GetFiles(Path.Combine(ContractsDirectory(), "pictures"), "*.md")
            .Select(Path.GetFileNameWithoutExtension)
            .Order(StringComparer.Ordinal);

        files.ShouldBe(PictureKinds.Names.Order(StringComparer.Ordinal));
    }

    [Test]
    public async Task Guide_WhenItGivesSlotSizes_ShouldMatchPictureSizesJson()
    {
        using var sizes = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(ContractsDirectory(), "picture-sizes.json")));
        var expected = sizes.RootElement.EnumerateObject()
            .ToDictionary(p => p.Name, p => (p.Value.GetProperty("width").GetInt32(), p.Value.GetProperty("height").GetInt32()));

        var given = SlotRow().Matches(await GuideAsync())
            .ToDictionary(m => m.Groups["slot"].Value, m => (int.Parse(m.Groups["w"].Value), int.Parse(m.Groups["h"].Value)));

        given.ShouldBe(expected, ignoreOrder: true);
    }

    [GeneratedRegex("`([a-z-]+)`")]
    private static partial Regex BackTicked();

    [GeneratedRegex(@"^\| `(?<slot>[a-z-]+)` \|.*\| (?<w>\d+) × (?<h>\d+) \|$", RegexOptions.Multiline)]
    private static partial Regex SlotRow();

    private static Task<string> GuideAsync() => File.ReadAllTextAsync(Path.Combine(ContractsDirectory(), "image-guide.md"));

    private static string ContractsDirectory() => Directory.GetParent(JsonShape.ScreensDirectory())!.FullName;
}

using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests;

[TestFixture]
public class JsonShapeTests
{
    private const string EXAMPLE = """
        { "id": "abc", "count": 2, "open": true, "lastChange": { "actor": "Sam" }, "rows": [{ "title": "One", "subtitle": "Sub" }] }
        """;

    [Test]
    public void AssertMatches_WhenShapeMatches_ShouldPass()
    {
        Should.NotThrow(() => Check("""
            { "id": "x", "count": 9, "open": false, "lastChange": { "actor": "Alex" }, "rows": [{ "title": "A", "subtitle": "B" }, { "title": "C", "subtitle": "D" }] }
            """));
    }

    [Test]
    public void AssertMatches_WhenNullAtAListedPath_ShouldPass()
    {
        Should.NotThrow(() => Check("""
            { "id": "x", "count": 9, "open": false, "lastChange": null, "rows": [{ "title": "A", "subtitle": null }] }
            """, "lastChange", "rows[].subtitle"));
    }

    [Test]
    public void AssertMatches_WhenAPropertyIsMissing_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": 9, "lastChange": { "actor": "Alex" }, "rows": [] }
            """).ShouldContain("open: missing");
    }

    [Test]
    public void AssertMatches_WhenAPropertyIsExtra_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": 9, "open": true, "lastChange": { "actor": "Alex", "at": "now" }, "rows": [] }
            """).ShouldContain("lastChange.at: not in the example");
    }

    [Test]
    public void AssertMatches_WhenAValueHasTheWrongKind_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": "9", "open": true, "lastChange": { "actor": "Alex" }, "rows": [] }
            """).ShouldContain("count: expected number, got string");
    }

    [Test]
    public void AssertMatches_WhenNullWhereNotAllowed_ShouldFail()
    {
        Fails("""
            { "id": null, "count": 9, "open": true, "lastChange": { "actor": "Alex" }, "rows": [] }
            """, "lastChange").ShouldContain("id: null, but null is not allowed here");
    }

    [Test]
    public void AssertMatches_WhenALaterArrayElementIsWrong_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": 9, "open": true, "lastChange": { "actor": "Alex" }, "rows": [{ "title": "A", "subtitle": "B" }, { "title": "C" }] }
            """).ShouldContain("rows[].subtitle: missing");
    }

    [Test]
    public void AssertMatches_WhenOpaquePathContentsDiffer_ShouldPass()
    {
        Should.NotThrow(() => Check("""
            { "id": "x", "count": 9, "open": true, "lastChange": { "anything": [1, 2], "else": null }, "rows": [] }
            """, new JsonShapeOptions { OpaquePaths = ["lastChange"] }));
    }

    [Test]
    public void AssertMatches_WhenOpaqueArrayElementsDifferFromEachOther_ShouldPass()
    {
        Should.NotThrow(() => Check("""
            { "id": "x", "count": 9, "open": true, "lastChange": { "actor": "A" }, "rows": [{ "title": "A", "subtitle": "B" }, { "other": 1 }] }
            """, new JsonShapeOptions { OpaquePaths = ["rows[]"] }));
    }

    [Test]
    public void AssertMatches_WhenOpaquePathHasTheWrongKind_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": 9, "open": true, "lastChange": ["not", "an", "object"], "rows": [] }
            """, new JsonShapeOptions { OpaquePaths = ["lastChange"] }).ShouldContain("lastChange: expected object, got array");
    }

    [Test]
    public void AssertMatches_WhenOpaquePathIsNullAndNotNullable_ShouldFail()
    {
        Fails("""
            { "id": "x", "count": 9, "open": true, "lastChange": null, "rows": [] }
            """, new JsonShapeOptions { OpaquePaths = ["lastChange"] }).ShouldContain("lastChange: null, but null is not allowed here");
    }

    [Test]
    public void AssertMatches_WhenOutsideTheOpaquePath_ShouldStillCompare()
    {
        Fails("""
            { "id": "x", "count": 9, "open": true, "lastChange": { "whatever": 1 }, "rows": [{ "title": "A" }] }
            """, new JsonShapeOptions { OpaquePaths = ["lastChange"] }).ShouldContain("rows[].subtitle: missing");
    }

    // Each screen example must match itself, or no shape test that uses it can pass. Slots vary by layout, so they are
    // opaque wherever slides appear.
    [TestCaseSource(nameof(ScreenExamples))]
    public void AssertMatches_WhenScreenExampleCheckedAgainstItself_ShouldPass(string file)
    {
        using var example = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));

        Should.NotThrow(() => JsonShape.AssertMatches(example.RootElement, file, ScreenShapes.SelfCheckOf(file)));
    }

    // The root-level live speech samples (src/contracts, one level above the screens) must match themselves too.
    [TestCaseSource(nameof(RootExamples))]
    public void AssertMatches_WhenRootExampleCheckedAgainstItself_ShouldPass(string name, JsonShapeOptions options)
    {
        using var example = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "..", name)));

        Should.NotThrow(() => JsonShape.AssertMatches(example.RootElement, example.RootElement, name, options));
    }

    [Test]
    public void AssertMatches_WhenExampleIsNullAtANullablePathAndActualIsNull_ShouldPass()
    {
        using var example = JsonDocument.Parse("""{ "nothing": null }""");
        using var actual = JsonDocument.Parse("""{ "nothing": null }""");

        Should.NotThrow(() => JsonShape.AssertMatches(actual.RootElement, example.RootElement, "the example", "nothing"));
    }

    [Test]
    public void AssertMatches_WhenExampleIsNullAndActualIsNotNull_ShouldFail()
    {
        using var example = JsonDocument.Parse("""{ "nothing": null }""");
        using var actual = JsonDocument.Parse("""{ "nothing": 1 }""");

        Should.Throw<ShouldAssertException>(() => JsonShape.AssertMatches(actual.RootElement, example.RootElement, "the example", "nothing"))
            .Message.ShouldContain("the example is null");
    }

    private static IEnumerable<TestCaseData> RootExamples() =>
    [
        new("caption-segment.json", ScreenShapes.CaptionSegment),
        new("captions-update.json", ScreenShapes.CaptionsUpdate),
        new("presentation-control.json", ScreenShapes.PresentationControl),
        new("speech-models.seed.json", new JsonShapeOptions { NullablePaths = ["[].licence"] }),
        new("hub-captions.json", new JsonShapeOptions()),
        new("speaker-view-messages.json", new JsonShapeOptions()),
    ];

    private static IEnumerable<string> ScreenExamples() =>
        Directory.GetFiles(JsonShape.ScreensDirectory(), "*.json").Select(file => Path.GetFileName(file)).Order();

    private static void Check(string actual, params string[] nullablePaths) =>
        Check(actual, new JsonShapeOptions { NullablePaths = nullablePaths });

    private static void Check(string actual, JsonShapeOptions options)
    {
        using var actualDocument = JsonDocument.Parse(actual);
        using var exampleDocument = JsonDocument.Parse(EXAMPLE);
        JsonShape.AssertMatches(actualDocument.RootElement, exampleDocument.RootElement, "the example", options);
    }

    private static string Fails(string actual, params string[] nullablePaths) =>
        Fails(actual, new JsonShapeOptions { NullablePaths = nullablePaths });

    private static string Fails(string actual, JsonShapeOptions options) =>
        Should.Throw<ShouldAssertException>(() => Check(actual, options)).Message;
}

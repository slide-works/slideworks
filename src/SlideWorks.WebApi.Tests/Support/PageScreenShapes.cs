using SlideWorks.WebApi.Features.Templates.Views;

namespace SlideWorks.WebApi.Tests.Support;

// The nullable paths of the page screens in src/contracts/screens, for JsonShape.AssertMatches, and the samples themselves
// as view records (what FakePages answers). JsonShape checks names and value kinds only, and takes the first element of an
// array as the example for all of them.
public static class PageScreenShapes
{
    public const string LIST_FILE = "pages.json";
    public const string EDITOR_FILE = "page-editor.json";
    public const string VISIBILITY_FILE = "page-visibility.json";

    // The owner is null on the actor's own rows (listed after the others in the sample, as JsonShape reads the first row as the example); the last page has no cursor.
    public static readonly JsonShapeOptions List = new() { NullablePaths = ["pages[].owner", "pages[].through", "pages[].shared", "nextCursor"] };

    public static readonly JsonShapeOptions Editor = new() { NullablePaths = ["owner", "through", "shared"] };

    public static readonly JsonShapeOptions Visibility = new();

    // A screen sample as its view record, read the way the wire is written.
    public static T Sample<T>(string file) => TemplateViewJson.Read<T>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
}

using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Templates.Views;

namespace SlideWorks.WebApi.Tests.Support;

// The nullable paths of the playbook screens in src/contracts/screens, for JsonShape.AssertMatches, and the samples
// themselves as view records (what the playbook fakes answer). JsonShape checks names and value kinds only, and takes
// the first element of an array as the example for all of them, so each sample's first row has every nullable field set.
public static class PlaybookScreenShapes
{
    public const string LIST_FILE = "playbooks.json";
    public const string EDITOR_FILE = "playbook-editor.json";
    public const string JOINED_FILE = "playbook-joined.json";
    public const string VISIBILITY_FILE = "playbook-visibility.json";

    // The owner is null on the caller's own rows; a playbook may name no template, and a usable template has no reason.
    public static readonly JsonShapeOptions List = new()
    {
        NullablePaths =
        [
            "mine[].template", "mine[].template.reason", "mine[].owner", "notice", "public[].template", "public[].template.reason", "public[].owner",
            "mine[].through", "mine[].shared", "public[].through", "public[].shared",
            "sharedWithMe[].template", "sharedWithMe[].template.reason", "sharedWithMe[].through", "sharedWithMe[].shared",
        ],
    };

    // The parts are opaque: a page, the own text and a missing page set different fields (a null at one is a value at another),
    // and JsonShape reads the first element as the example for all. The route tests check each part's property names.
    public static readonly JsonShapeOptions Editor = new() { NullablePaths = ["template", "template.reason", "owner", "through", "shared"], OpaquePaths = ["parts"] };

    public static readonly JsonShapeOptions Joined = new();

    public static readonly JsonShapeOptions Visibility = new();

    // A screen sample as its view record, read the way the wire is written.
    public static T Sample<T>(string file) => TemplateViewJson.Read<T>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
}

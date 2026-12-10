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
    public const string SHARING_FILE = "playbook-sharing.json";
    public const string PUBLIC_FILE = "playbook-public.json";

    // The owner is null on the caller's own rows; a playbook may name no template, and a usable template has no reason.
    public static readonly JsonShapeOptions List = new()
    {
        NullablePaths = ["mine[].template", "mine[].template.reason", "mine[].owner", "shared[].template", "shared[].template.reason", "shared[].owner"],
    };

    public static readonly JsonShapeOptions Editor = new() { NullablePaths = ["template", "template.reason", "owner"] };

    // Only the owner sees the sharing dialog, and the warning is there only when a named viewer can't use the template.
    public static readonly JsonShapeOptions Sharing = new() { NullablePaths = ["templateWarning"] };

    public static readonly JsonShapeOptions Public = new() { NullablePaths = ["templateName"] };

    // A screen sample as its view record, read the way the wire is written.
    public static T Sample<T>(string file) => TemplateViewJson.Read<T>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
}

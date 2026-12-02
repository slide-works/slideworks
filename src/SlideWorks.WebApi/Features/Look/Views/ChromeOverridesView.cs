using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.Core.Look;

namespace SlideWorks.WebApi.Features.Look.Views;

// A deck's chrome overrides (L5, D17), stored as Deck.ChromeJson. A null field means the template's default; a deck
// with no overrides stores null. JoinBar (J6) is the small QR and code on every slide while live; it is off by default (D5),
// so it is a plain boolean, not an override of a template value. TopBar (D13) is "none", "accent" or null for the
// template's default; it is left out of the JSON when null, so a deck that never set it stores what it always stored.
// Captions (L3) is whether the big screen shows the heard words; it is off by default, always in the view, and left out of what is stored when off.
// CaptionsLanguage is the language the big screen shows them in: null for as heard, left out of what is stored when null.
public sealed record ChromeOverridesView(
    bool? Tracker,
    string? Footer,
    bool? Progress,
    bool JoinBar,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? TopBar = null,
    bool Captions = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CaptionsLanguage = null)
{
    public static readonly ChromeOverridesView None = new(null, null, null, false);

    public static ChromeOverridesView From(string? chromeJson)
        => chromeJson is null ? None : JsonSerializer.Deserialize<ChromeOverridesView>(chromeJson, JsonSerializerOptions.Web) ?? None;

    // What Deck.ChromeJson stores for these overrides: null when none is set.
    public string? ToJson()
    {
        if (this == None)
        {
            return null;
        }
        var stored = JsonSerializer.SerializeToNode(this, JsonSerializerOptions.Web)!.AsObject();
        if (!Captions)
        {
            stored.Remove("captions");
        }
        return stored.ToJsonString();
    }

    public TemplateChrome ApplyTo(TemplateChrome chrome)
        => chrome with
        {
            Tracker = Tracker ?? chrome.Tracker,
            Footer = Footer ?? chrome.Footer,
            Progress = Progress ?? chrome.Progress,
        };
}

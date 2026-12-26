using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Templates.Views;

// One template on the templates page (templates.json). Name is the label and ShortName the manifest's name. Type is
// "Head family / Body family". Palette is the palette's label, or "any" when the template brings none. Version is 0
// while only a draft exists. Owner is a display name, and null on the caller's own template and on a built-in.
// DraftWaiting is true when a published template of the caller's has a draft that differs from the latest version.
// ChecksLeft counts the rows that stop publishing the caller's unpublished draft.
// ViewerCount counts the named viewers of the caller's own template.
public sealed record TemplateRowView(
    string Id,
    string Name,
    string ShortName,
    string Purpose,
    string Type,
    string Palette,
    bool PaletteLocked,
    int Version,
    TemplateStatus Status,
    int DeckCount,
    string UpdatedLabel,
    DeckSharing Sharing,
    string? Owner,
    bool DraftWaiting = false,
    int ChecksLeft = 0,
    int ViewerCount = 0);

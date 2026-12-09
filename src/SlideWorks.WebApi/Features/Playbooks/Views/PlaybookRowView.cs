using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// One playbook on the playbooks page, and a candidate of PlaybookResolution. Owner is a display name, null on the
// caller's own. Updated is pre-formatted, such as "2 min ago".
public sealed record PlaybookRowView(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    PlaybookTemplateView? Template,
    int RequiredInputs,
    int OptionalInputs,
    DeckSharing Sharing,
    string? Owner,
    string Updated);

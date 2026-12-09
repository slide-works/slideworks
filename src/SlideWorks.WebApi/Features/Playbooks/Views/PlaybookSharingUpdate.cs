using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// PUT /api/playbooks/{id}/sharing: the level and, for named, the viewers' e-mails. Null Viewers keeps the list.
public sealed record PlaybookSharingUpdate([property: JsonRequired] DeckSharing Level, IReadOnlyList<string>? Viewers);

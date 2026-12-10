using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET and PUT /api/playbooks/{id}/sharing (src/contracts/screens/playbook-sharing.json). Link is {base}/pb/{id}.
// TemplateWarning is set when the playbook names a template some named viewers can't use.
public sealed record PlaybookSharingView(DeckSharing Level, IReadOnlyList<string> Viewers, string Link, PlaybookTemplateWarning? TemplateWarning);

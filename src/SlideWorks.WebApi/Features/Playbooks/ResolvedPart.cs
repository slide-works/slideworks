using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Features.Playbooks;

// One part of a playbook resolved for a reader (SW-1430 C3), the input of PromptJoin. OwnerName is null when the reader owns
// the page; Text is null when the part is missing; the prompt part carries the playbook's own text.
public sealed record ResolvedPart(
    PlaybookPartKind Kind,
    string? PageId,
    string? ShortName,
    string? Name,
    Guid? OwnerId,
    string? OwnerName,
    Visibility? Visibility,
    long? Revision,
    string? Text,
    ResolvedPartMissing? Missing,
    string? Purpose = null);

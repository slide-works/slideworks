using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// One part of a playbook as the reader sees it (SW-1430 C3). A prompt part sets only Kind and Length (the own text's
// length). For a page, Owner is a display name, null when the reader owns it; a missing page has null Visibility,
// Revision and Length, and a "notShared" one null ShortName and Name too (C10).
// Purpose is the page's one line, null for the own text and a missing page.
// Files counts a page's files and FilesChanged says when one last changed, such as "3 days ago": Files is null for the own
// text and a missing page, FilesChanged also for a page with no files.
public sealed record PlaybookPartView(
    PlaybookPartKind Kind,
    string? PageId,
    string? ShortName,
    string? Name,
    string? Owner,
    Visibility? Visibility,
    long? Revision,
    int? Length,
    PlaybookPartMissing? Missing,
    int? Files,
    string? FilesChanged,
    string? Purpose = null);

namespace SlideWorks.WebApi.Features.Pages.Views;

// One file a page holds. Sha256 is of the bytes, in lowercase hex; IsText says it can be shown as plain text. Changed is
// pre-worded like a page's LastEdit, such as "3 days ago, Sam Rivera via the web".
public sealed record PageFileView(string Id, string Name, long Bytes, bool IsText, string Sha256, string Changed);

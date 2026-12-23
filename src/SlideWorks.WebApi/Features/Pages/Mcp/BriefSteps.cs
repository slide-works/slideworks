namespace SlideWorks.WebApi.Features.Pages.Mcp;

// Steps that the get_playbook and try_page briefs word the same way.
public static class BriefSteps
{
    // The image guide step (C7), after the step that gathers data.
    public const string IMAGES = "For code, use the code layout; for a chart, use the chart layout. When they can't show it, or the template doesn't allow them, call image_guide and make the picture its way, then put it in an image slot of a layout the template allows.";

    // Only when there are files. what is "page" or "playbook".
    public static string Files(string what) => $"This {what} brings files, listed under Files. Read each one with get_page_file and save it at its path.";
}

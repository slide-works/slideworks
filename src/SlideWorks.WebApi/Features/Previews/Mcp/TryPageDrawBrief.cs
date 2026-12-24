using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.Core.Rendering;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// The steps and Markdown brief try_page gives an agent when the server draws. Pure: no I/O.
public static class TryPageDrawBrief
{
    private const string NO_DECK = "Don't call create_deck: a preview makes no deck. SlideWorks keeps the slides, images and pictures for 24 hours, where only the person can open them.";

    public static IReadOnlyList<string> Steps(string templateRef, string uploadUrl, bool bringsFiles)
        =>
        [
            "The page may name inputs in bold. A playbook would declare them. Ask the person for the ones you need, in one message.",
            "Gather the data with your own tools.",
            .. bringsFiles ? [BriefSteps.Files("page")] : Array.Empty<string>(),
            BriefSteps.IMAGES,
            $"Get the template's layouts: call list_layouts with template \"{templateRef}\" and detail \"compact\".",
            $"Send each image file your slides use, one command each, such as `curl --fail-with-body -T chart.png \"{uploadUrl}/chart.png\"`. Name the file in its image slot, as {{\"image\": \"chart.png\", \"alt\": \"…\"}}. In the address, write the file name URL-escaped (a space is %20); the slot names the file as it is. The id of a picture from image_guide goes in an image slot too, with nothing to send. The address works for {(int)RenderTokens.LifetimeOf(RenderPurpose.PreviewFiles).TotalMinutes} minutes; calling try_page without slides gives a new one.",
            "Call try_page again with the same page, text and template, plus title and slides: each slide as add_slides takes it, {\"layout\": \"…\", \"slots\": {…}, \"notes\": \"…\"}.",
            "Fix what `refused` and `findings` name, and call try_page again with every slide: unchanged slides keep their pictures.",
            "Look at every picture.",
            "Give the person the link in `url`: only they can open it, and it works for 24 hours.",
        ];

    public static string From(PageEditorView? page, string? given, ResolvedTemplate template, IReadOnlyList<string> steps)
        => TryPageBrief.Heading(page, given, template.Template.Label, template.Ref, NO_DECK)
            + TryPageBrief.HowTo(steps)
            + TryPageBrief.Page(page, given);
}

using System.Text;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Render.Draft;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// The Markdown brief try_page gives an agent, and the steps it lists (C2): one page run on its own as if it were a playbook
// with only this page in it, drawn as pictures on the agent's computer. Pure: no I/O. page is null for a page never saved,
// and given is the unsaved text, which replaces the page's own.
public static class TryPageBrief
{
    private const string NO_DECK = "Don't call create_deck: a preview makes no deck, and nothing is saved in SlideWorks.";

    public static IReadOnlyList<string> Steps(LocalPreview preview, bool bringsFiles = false)
    {
        var folder = preview.Folder;
        return
        [
            "The page may name inputs in bold. A playbook would declare them. Ask the person for the ones you need, in one message.",
            "Gather the data with your own tools.",
            .. bringsFiles ? [BriefSteps.Files("page")] : Array.Empty<string>(),
            BriefSteps.IMAGES,
            $"Get the template's layouts: call list_layouts with template \"{preview.TemplateRef}\" and detail \"compact\".",
            $"Empty the folder `{folder}/` in your working folder, then write every slide into `{folder}/slides.json` in one go, as {{\"title\": \"…\", \"slides\": [{{\"layout\": \"…\", \"slots\": {{…}}, \"notes\": \"…\"}}]}}. Put each image file in the same folder and name it in its image slot, as {{\"image\": \"chart.png\", \"alt\": \"…\"}}. Don't name an image slide-<n>.png.",
            $"Save the script below as `{folder}/preview.mjs`, then run `npm install --no-save --prefix {LocalPreviews.ROOT} playwright@{PreviewInstructions.PLAYWRIGHT_VERSION}` and `node {folder}/preview.mjs`. The first run can take several minutes, because it may have to download a browser.",
            "Fix what `refused` or the measured findings name in slides.json, and run the script again.",
            "Look at every picture.",
            $"Show the pictures to the person and give them the path to `{folder}/index.html`.",
        ];
    }

    public static string From(PageEditorView? page, string? given, LocalPreview preview)
    {
        var text = new StringBuilder(Heading(page, given, preview.TemplateName, preview.TemplateRef));
        var files = page?.Files ?? [];
        text.Append(HowTo(Steps(preview, files.Count > 0)));
        text.Append($"\nThe script's address works for {preview.ExpiresInSeconds / 60} minutes. After that, call try_page again.\n");
        text.Append($"\n## preview.mjs\n\n```js\n{preview.Script}```\n");
        text.Append(Page(page, given));
        return text.ToString();
    }

    // What is previewed, on which template: the start of the brief, whoever draws.
    public static string Heading(PageEditorView? page, string? given, string templateName, string templateRef)
        => Heading(page, given, templateName, templateRef, NO_DECK);

    // The same, with what to say about a deck and what is kept, which depends on who draws.
    public static string Heading(PageEditorView? page, string? given, string templateName, string templateRef, string noDeck)
    {
        var text = new StringBuilder();
        if (page is null)
        {
            text.Append("# Previewing a new page\n");
        }
        else
        {
            text.Append($"# Previewing a page: {page.Name}  ({page.ShortName} · {page.Id} · revision {page.Revision})\n");
            var whose = page.Owner == null ? "Yours" : $"By {page.Owner}";
            var who = page.Visibility == Visibility.Public ? "public" : "private";
            text.Append($"{whose}, {who}.\n");
        }

        text.Append("You're previewing one page on its own, as if it were a playbook with only this page in it.\n");
        if (page is not null && given is not null)
        {
            text.Append("The text below isn't saved. Use it in place of the page's saved text.\n");
        }

        text.Append($"Template: {templateName} ({templateRef}).\n");
        text.Append($"{noDeck}\n");
        return text.ToString();
    }

    public static string HowTo(IReadOnlyList<string> steps)
    {
        var text = new StringBuilder("\n## How to preview it\n\n");
        for (var i = 0; i < steps.Count; i++)
        {
            text.Append($"{i + 1}. {steps[i]}\n");
        }
        return text.ToString();
    }

    // The end of the brief: the files the page brings and its text.
    public static string Page(PageEditorView? page, string? given)
    {
        var text = new StringBuilder();
        var files = page?.Files ?? [];
        if (files.Count > 0)
        {
            text.Append($"\n## Files\n\n{PageFileTable.From([new PageFolder(page!.ShortName, page.Owner, files)])}");
        }
        text.Append($"\n## Page\n\n{given ?? page?.Text}\n");
        return text.ToString();
    }
}

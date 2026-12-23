using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Mcp;

// TryPageBrief.From is pure, so these read its Markdown and steps straight from the page sample, for the caller's own page,
// someone else's public one, someone else's private one (which a reader normally can't see, so the wording is only pinned)
// and a page never saved.
[TestFixture]
public class TryPageBriefTests
{
    private static readonly LocalPreview _preview = new("talk", "Talk", "http://localhost/render/draft#token=t", 3600, "slideworks-previews/shiplean-sprint-data", "// script\n");

    private static PageEditorView Sample => PageScreenShapes.Sample<PageEditorView>(PageScreenShapes.EDITOR_FILE);

    [TestCase(null, Visibility.Public, "Yours, public.")]
    [TestCase("Mira Okafor", Visibility.Public, "By Mira Okafor, public.")]
    [TestCase("Mira Okafor", Visibility.Private, "By Mira Okafor, private.")]
    public void From_WhenThePageIsSaved_ShouldWriteTheWholeBrief(string? owner, Visibility visibility, string whose)
    {
        var page = Sample with { Owner = owner, Visibility = visibility };

        TryPageBrief.From(page, null, _preview).ShouldBe($$"""
            # Previewing a page: ShipLean sprint data  (shiplean-sprint-data · pg_K3m9QaV2xR8t · revision 4)
            {{whose}}
            You're previewing one page on its own, as if it were a playbook with only this page in it.
            Template: Talk (talk).
            Don't call create_deck: a preview makes no deck, and nothing is saved in SlideWorks.

            ## How to preview it

            1. The page may name inputs in bold. A playbook would declare them. Ask the person for the ones you need, in one message.
            2. Gather the data with your own tools.
            3. Get the template's layouts: call list_layouts with template "talk" and detail "compact".
            4. Empty the folder `slideworks-previews/shiplean-sprint-data/` in your working folder, then write every slide into `slideworks-previews/shiplean-sprint-data/slides.json` in one go, as {"title": "…", "slides": [{"layout": "…", "slots": {…}, "notes": "…"}]}. Put each image file in the same folder and name it in its image slot, as {"image": "chart.png", "alt": "…"}. Don't name an image slide-<n>.png.
            5. Save the script below as `slideworks-previews/shiplean-sprint-data/preview.mjs`, then run `npm install --no-save --prefix slideworks-previews playwright@1.62.0` and `node slideworks-previews/shiplean-sprint-data/preview.mjs`. The first run can take several minutes, because it may have to download a browser.
            6. Fix what `refused` or the measured findings name in slides.json, and run the script again.
            7. Look at every picture.
            8. Show the pictures to the person and give them the path to `slideworks-previews/shiplean-sprint-data/index.html`.

            The script's address works for 60 minutes. After that, call try_page again.

            ## preview.mjs

            ```js
            // script
            ```

            ## Page

            {{page.Text}}

            """);
    }

    [Test]
    public void From_WhenTheTextIsUnsaved_ShouldPutItInPlaceOfTheSavedText()
    {
        var brief = TryPageBrief.From(Sample, "Draft words", _preview);

        brief.ShouldContain("The text below isn't saved. Use it in place of the page's saved text.");
        brief.ShouldEndWith("## Page\n\nDraft words\n");
        brief.ShouldNotContain(Sample.Text);
    }

    [Test]
    public void From_WhenThePageWasNeverSaved_ShouldNameNoPage()
    {
        var brief = TryPageBrief.From(null, "Draft words", _preview);

        brief.ShouldStartWith("# Previewing a new page\nYou're previewing");
        brief.ShouldEndWith("## Page\n\nDraft words\n");
        brief.ShouldNotContain("The text below isn't saved");
    }

    [Test]
    public void Steps_WhenListed_ShouldBeTheNumberedLinesOfTheBrief()
    {
        var brief = TryPageBrief.From(Sample, null, _preview);
        var steps = TryPageBrief.Steps(_preview);

        steps.Count.ShouldBe(8);
        for (var i = 0; i < steps.Count; i++)
        {
            brief.ShouldContain($"\n{i + 1}. {steps[i]}\n");
        }
        steps.ShouldNotContain(step => step.Contains("create_deck", StringComparison.Ordinal));
    }
}

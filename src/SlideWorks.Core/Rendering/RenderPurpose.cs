namespace SlideWorks.Core.Rendering;

// What a render token lets a headless browser do (L9): Preview opens one deck's slide render pages for the
// agent's own screenshots; Card lets the server's card engine render that deck's share card; Print lets the PDF engine
// read one deck's print view; Speaker lets the app's WebViews show one deck's slides on the speaker's phone; Draft, issued for a
// template rather than a deck, lets the draft page check and draw an agent's unsaved slides on it; PreviewFiles, issued for a page
// preview, lets an agent send that preview its image files.
public enum RenderPurpose
{
    Preview,
    Card,
    Print,
    Speaker,
    Draft,
    PreviewFiles,
}

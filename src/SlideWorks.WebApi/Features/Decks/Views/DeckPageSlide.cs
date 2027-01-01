using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;

namespace SlideWorks.WebApi.Features.Decks.Views;

// One slide on the deck page, notes included (the page is the owner's). Id is the slide's own, which is how the browser
// names it when it links a file. Number is 1-based. Headline is the slide's
// one-line name in the list: its headline slot where the layout has one, title.title, divider.title, quiz.title, a
// question layout's question, "Join" for the join slide, or the first 80 characters of quote.quote or of statement.statement
// on one line; null only when the layout has no text that fits. Link is root-relative:
// /d/{id}/{slug}#{number}. Slots are the stored slots, whose shape depends on the layout. Notes read with the deep-dive
// prefix while DeepDive is set (D16). Surface is the surface the slide is drawn on, "light" or "dark" (K6).
// Template is the deck's resolved template, which finds the layout.
public sealed record DeckPageSlide(
    Guid Id,
    int Number,
    string Layout,
    int? Part,
    bool DeepDive,
    string Surface,
    string? Headline,
    int Steps,
    string? Notes,
    string Link,
    JsonElement Slots,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SlideTimerView? Timer = null)
{
    private const int QUOTE_HEADLINE_LENGTH = 80;

    // What a qa slide with no title shows (the client draws the same words).
    private const string QA_TITLE = "Questions from the room";

    // The join slide has no text of its own to be named by.
    private const string JOIN_HEADLINE = "Join";

    public static DeckPageSlide From(Deck deck, Slide slide, ResolvedTemplate template)
    {
        var number = slide.Position + 1;
        var slots = SlideJson.Slots(slide);
        return new DeckPageSlide(
            slide.Id,
            number,
            slide.Layout,
            slide.Part,
            slide.DeepDive,
            DeckPlaySlide.SurfaceOf(slide, template),
            HeadlineOf(slide.Layout, slots),
            slide.Steps,
            DeckNotes.Of(slide),
            DeckLinks.Slide(deck.Id, deck.Slug, number),
            slots,
            SlideTimerView.Of(slide, slots));
    }

    // Also the presenter view's headline (PresenterSlide), so the two lists name a slide the same way.
    public static string? HeadlineOf(string layout, JsonElement slots) => layout switch
    {
        "title" or "divider" or "quiz" => Text(slots, "title"),
        "quote" => Shorten(Text(slots, "quote")),
        "statement" => Shorten(Text(slots, "statement")?.ReplaceLineEndings(" ")),
        "poll" or "scales" or "ranking" or "points" or "grid" or "guess" or "pin" or "word-cloud" or "open-text" => Text(slots, "question"),
        JoinLayout.NAME => JOIN_HEADLINE,
        "qa" => Text(slots, "title") is { Length: > 0 } title ? title : QA_TITLE,
        _ => Text(slots, "headline"),
    };

    private static string? Text(JsonElement slots, string name) =>
        slots.ValueKind == JsonValueKind.Object
        && slots.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    // The first 80 UTF-16 code units, stepping back one rather than splitting a surrogate pair.
    private static string? Shorten(string? text)
    {
        if (text == null || text.Length <= QUOTE_HEADLINE_LENGTH)
        {
            return text;
        }
        var length = char.IsHighSurrogate(text[QUOTE_HEADLINE_LENGTH - 1]) ? QUOTE_HEADLINE_LENGTH - 1 : QUOTE_HEADLINE_LENGTH;
        return text[..length];
    }
}

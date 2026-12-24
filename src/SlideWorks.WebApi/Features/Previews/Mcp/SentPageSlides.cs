using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// The slides of a try_page call, checked by the draft check. Json is the array the draft page is later given: the slides as
// sent, with null for one it could not read, which would otherwise fail every slide there. Images are the names the slides
// that fit use.
public sealed class SentPageSlides
{
    private const string NOT_A_SLIDE = "slide: not in the shape add_slides takes it";

    // Room in the draft endpoint's request for what goes with the slides.
    private const int REQUEST_ROOM = 64 * 1024;

    private static readonly JsonSerializerOptions WEB = new(JsonSerializerDefaults.Web);

    private readonly IReadOnlyList<SentSlide> _slides;
    private readonly IReadOnlyDictionary<int, IReadOnlyList<string>> _imagesOf;

    private SentPageSlides(string title, string json, IReadOnlyList<SentSlide> slides, IReadOnlyDictionary<int, IReadOnlyList<string>> imagesOf)
    {
        Title = title;
        Json = json;
        _slides = slides;
        _imagesOf = imagesOf;
        Images = [.. imagesOf.Values.SelectMany(names => names).Distinct(StringComparer.Ordinal)];
    }

    public string Title { get; }

    public string Json { get; }

    public IReadOnlyList<string> Images { get; }

    public static async Task<SentPageSlides> CheckAsync(ResolvedTemplate template, string? title, IReadOnlyList<JsonElement> slides)
    {
        var checkedTitle = DraftRenders.CheckDeck(slides.Count, title);

        var drafts = new List<DraftSlideRequest?>(slides.Count);
        var unread = new HashSet<int>();
        foreach (var slide in slides)
        {
            DraftSlideRequest? draft = null;
            if (slide.ValueKind == JsonValueKind.Object)
            {
                try
                {
                    draft = slide.Deserialize<DraftSlideRequest>(WEB);
                }
                catch (Exception error) when (error is JsonException or InvalidOperationException)
                {
                    unread.Add(drafts.Count + 1);
                }
            }
            drafts.Add(draft);
        }

        var json = $"[{string.Join(",", slides.Select((slide, index) => drafts[index] is null ? "null" : slide.GetRawText()))}]";
        if (Encoding.UTF8.GetByteCount(json) > DraftRenders.MAX_BYTES - REQUEST_ROOM)
        {
            throw new BadRequestException("slides: at most 2 MB of JSON");
        }

        var namesOf = drafts.Select(draft => NamesIn(draft)).ToList();
        var everyName = namesOf.SelectMany(names => names).Distinct(StringComparer.Ordinal).ToList();
        // Every name counts as sent here: the ones that weren't are found afterwards, and refused in their own words.
        var (_, refused) = await DraftRenders.CheckSlidesAsync(template, everyName, drafts);
        var errorOf = refused.ToDictionary(refusal => refusal.Number, refusal => refusal.Error);

        var sent = new List<SentSlide>(drafts.Count);
        var imagesOf = new Dictionary<int, IReadOnlyList<string>>();
        for (var i = 0; i < drafts.Count; i++)
        {
            var number = i + 1;
            var draft = drafts[i];
            var layout = Clean(draft?.Layout) ?? "";
            var refusal = unread.Contains(number) ? NOT_A_SLIDE : errorOf.GetValueOrDefault(number);
            var notes = draft?.Notes is { Length: <= SlideChecks.NOTES_MAX_LENGTH } kept ? Clean(kept) : null;
            sent.Add(new SentSlide(number, layout, NameOf(draft, number, layout), notes, refusal));
            if (refusal is null && namesOf[i].Count > 0)
            {
                imagesOf[number] = namesOf[i];
            }
        }

        return new SentPageSlides(checkedTitle, json, sent, imagesOf);
    }

    // The slides, with those that name an image that wasn't uploaded refused.
    public IReadOnlyList<SentSlide> Refusing(IReadOnlyList<string> missing)
    {
        var absent = missing.ToHashSet(StringComparer.Ordinal);
        return [.. _slides.Select(slide =>
        {
            var names = _imagesOf.GetValueOrDefault(slide.Number, []).Where(absent.Contains).ToList();
            return names.Count == 0 ? slide : slide with { Refusal = NotUploaded(slide.Number, names) };
        })];
    }

    private static string NotUploaded(int number, IReadOnlyList<string> names)
        => names.Count == 1
            ? $"Slide {number}: {names[0]} wasn't uploaded. Send it to the image address, then call try_page again."
            : $"Slide {number}: {string.Join(", ", names.Take(names.Count - 1))} and {names[^1]} weren't uploaded. Send them to the image address, then call try_page again.";

    private static IReadOnlyList<string> NamesIn(DraftSlideRequest? draft)
    {
        if (draft is null)
        {
            return [];
        }
        var images = new DraftImages([]);
        images.WithIds(draft.Slots);
        return [.. images.Named.Distinct(StringComparer.Ordinal)];
    }

    // What the preview page calls the slide: its title or heading, else its layout.
    private static string NameOf(DraftSlideRequest? draft, int number, string layout)
    {
        if (draft is { Slots.ValueKind: JsonValueKind.Object })
        {
            foreach (var slot in (ReadOnlySpan<string>)["title", "headline", "heading"])
            {
                if (draft.Slots.TryGetProperty(slot, out var value) && value.ValueKind == JsonValueKind.String && Text(value) is { } text)
                {
                    return text;
                }
            }
        }
        return layout.Length > 0 ? layout : $"Slide {number}";
    }

    // A lone surrogate can't be read as a string.
    private static string? Text(JsonElement value)
    {
        try
        {
            var text = Clean(value.GetString());
            return string.IsNullOrWhiteSpace(text) ? null : text;
        }
        catch (InvalidOperationException)
        {
            return null;
        }
    }

    // Postgres can't store the NUL character.
    private static string? Clean(string? text) => text?.Replace("\0", "", StringComparison.Ordinal);
}

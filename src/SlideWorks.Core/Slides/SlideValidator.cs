using System.Text.Json;

namespace SlideWorks.Core.Slides;

// The one check every slide passes before it is stored (D3, K2): the layout is known, and the slots
// match its schema.
public static class SlideValidator
{
    public const string NOT_UTF16 = "text is not valid UTF-16";

    public static SlideValidationResult Validate(string layout, JsonElement slots) => Validate(layout, slots, LayoutCatalogue.LayoutNames);

    // The same, for a deck whose template allows only these layouts: a name that is not a built-in is refused naming them.
    public static SlideValidationResult Validate(string layout, JsonElement slots, IEnumerable<string> knownLayouts)
    {
        var definition = LayoutCatalogue.Find(layout);
        if (definition is not null)
        {
            return Validate(definition, slots, FitWidths.Default);
        }

        var validation = new SlotValidation();
        if (!IsValidUtf16(slots))
        {
            validation.Fail("slots", NOT_UTF16);
        }
        else
        {
            validation.Fail("layout", $"unknown layout '{EchoText.Of(layout ?? "")}' (known: {string.Join(", ", knownLayouts)})");
        }

        return Result(validation);
    }

    // The same check for a layout already found, with the glyph widths of the deck's fonts. The
    // surface is the slide's own: "light", "dark" or null. One the layout cannot take is refused.
    // keptTitle is the title an edited quiz slide already has (SlotValidation.KeptTitle). timer is the one the slide will
    // have: it narrows the headline and kicker of a slide that can hold one, and is refused on any other.
    public static SlideValidationResult Validate(LayoutDefinition definition, JsonElement slots, FitWidths widths, string? surface = null, string? keptTitle = null, SlideTimer? timer = null)
    {
        var readable = IsValidUtf16(slots);
        // Only a slide that can hold the timer leaves room for it: any other is told that it can't, and nothing about the ring.
        var beside = readable && timer is not null && SlideTimerRules.MayHold(definition, slots) ? timer : null;
        var validation = new SlotValidation { Widths = widths, KeptTitle = keptTitle, Timer = beside };
        SlideSurface.Resolve(definition, surface, validation);
        if (!readable)
        {
            // Reading a lone surrogate (half an emoji, such as an escaped "\ud83d") as a .NET string throws, so the
            // schema walk would never return. Refuse the whole slide before it starts.
            validation.Fail("slots", NOT_UTF16);
        }
        else
        {
            definition.Validate(slots, validation);
            SlideTimerRules.Check(definition, slots, timer, validation);
        }

        return Result(validation);
    }

    private static SlideValidationResult Result(SlotValidation validation) =>
        new(validation.Errors.ToArray(), validation.ErrorCount == 0 ? validation.ImageIds.ToArray() : [])
        {
            Regions = validation.Regions,
        };

    // True when every property name and string value in the slots decodes to valid UTF-16.
    public static bool IsValidUtf16(JsonElement element)
    {
        try
        {
            Decode(element);
            return true;
        }
        catch (InvalidOperationException)
        {
            return false;
        }
    }

    private static void Decode(JsonElement element)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    _ = property.Name;
                    Decode(property.Value);
                }

                break;
            case JsonValueKind.Array:
                foreach (var item in element.EnumerateArray())
                {
                    Decode(item);
                }

                break;
            case JsonValueKind.String:
                _ = element.GetString();
                break;
        }
    }
}

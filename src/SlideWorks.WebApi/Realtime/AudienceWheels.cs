using System.Text.Json;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Realtime;

// The presentation's wheel as guests get it (SW-623 C5), and the one place the language of a picked name is chosen.
public static class AudienceWheels
{
    // Null with no wheel, or when the slide composed isn't the wheel's: an edit can move slides under the presentation.
    // ownSlots are the slide's as stored and mergedSlots as the guest's language has them. Built field by field, so the
    // key and what only a presenter needs never reach a guest.
    public static AudienceWheel? Of(PresentationWheel? wheel, Slide? currentSlide, JsonElement ownSlots, JsonElement mergedSlots)
    {
        if (wheel is null
            || currentSlide is null
            || DeckWheel.Read(currentSlide.Id, currentSlide.Layout, currentSlide.SlotsJson) is not { } deckWheel
            || wheel.Key != DeckWheel.KeyOf(currentSlide.Id, ownSlots))
        {
            return null;
        }
        var last = wheel.Last is { } pick ? pick with { Name = NameOf(pick.Index, pick.Name, deckWheel.Facts.Entries, mergedSlots) } : null;
        return new AudienceWheel(wheel.Total, wheel.On, wheel.Off, last, wheel.Before, wheel.Spin);
    }

    // The entry in the guest's language while the deck's own at that index is still the name picked, else that name. Before
    // keeps no index, so its names always go as stored.
    private static string NameOf(int index, string stored, IReadOnlyList<string> own, JsonElement merged)
        => index >= 0 && index < own.Count && own[index] == stored
            ? merged.GetProperty("entries")[index].GetString()!
            : stored;
}

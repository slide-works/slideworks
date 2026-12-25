using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Join;

// GET /api/join/{code} (src/contracts/screens/guest.json, J3). State contains only the current slide.
// DeckUrl is the player's link when shared by link. JoinUrl and JoinHostLabel match the presenter's join slide.
// Translations lists the languages guests can pick while the talk is live.
public sealed record GuestView(
    string DeckTitle,
    string PresenterName,
    LookView Look,
    string? DeckUrl,
    string JoinUrl,
    string JoinHostLabel,
    AudienceState State,
    GuestTranslations? Translations);

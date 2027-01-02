using System.Globalization;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// How long a guest can still download after a session (SW-569 C11, D4): through the seventh day after the day it ended, in
// UTC. Pure.
public static class FilesUntil
{
    public const int DAYS = 7;

    // The first moment the files are gone.
    public static DateTimeOffset CutOff(DateTimeOffset endedAt) => new(LastDay(endedAt).AddDays(1), TimeSpan.Zero);

    // The last day to download, as a month and day in the page's language; null is English.
    public static string Label(DateTimeOffset endedAt, string? language)
    {
        var day = LastDay(endedAt);
        if (language is null or "en")
        {
            return day.ToString("d MMMM", CultureInfo.InvariantCulture);
        }
        var culture = CultureInfo.GetCultureInfo(language);
        var format = (DateTimeFormatInfo)culture.DateTimeFormat.Clone();
        // Some languages default to a calendar with other months and days. The Thai one differs only in the year.
        if (format.Calendar is not (GregorianCalendar or ThaiBuddhistCalendar))
        {
            format.Calendar = culture.OptionalCalendars.OfType<GregorianCalendar>().First();
        }
        return day.ToString(format.MonthDayPattern, format);
    }

    private static DateTime LastDay(DateTimeOffset endedAt) => endedAt.UtcDateTime.Date.AddDays(DAYS);
}

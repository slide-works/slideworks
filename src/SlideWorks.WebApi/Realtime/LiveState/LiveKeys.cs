namespace SlideWorks.WebApi.Realtime.LiveState;

// Every live key and lock name (C9), one prefix per area. An area builds its names here and reads only its own keys; another
// area's state is reached through that area's interface. TTLs are the area's: presenting 2 h (the idle expiry), every other
// area 12 h refreshed on write.
public static class LiveKeys
{
    public static readonly TimeSpan PresentingTtl = TimeSpan.FromHours(2);

    public static readonly TimeSpan AreaTtl = TimeSpan.FromHours(12);

    // Presenting.
    public static string Present(string deckId) => $"present:{deckId}";

    public const string PRESENT_DECKS = "present:decks";

    public static string PresentLock(string deckId) => $"present:{deckId}";

    // Audience feed and roster.
    public static string Feed(string deckId, string language) => $"feed:{deckId}:{language}";

    public static string FeedLanguages(string deckId) => $"feed:{deckId}:langs";

    public static string FeedLock(string deckId) => $"feed:{deckId}";

    public static string Roster(string deckId, string part) => $"roster:{deckId}:{part}";

    public static string RosterConnection(string connectionId) => $"roster-conn:{connectionId}";

    public static string RosterSession(string deckId) => $"roster-session:{deckId}";

    public static string RosterLock(string deckId) => $"roster:{deckId}";

    // Polls and Q&A.
    public static string PollArrival(string deckId) => $"poll-arrival:{deckId}";

    public static string PollPublishLock(string deckId) => $"poll-publish:{deckId}";

    public static string PollArrivalLock(string deckId) => $"poll-arrival:{deckId}";

    public static string QuizArrivalLock(string deckId) => $"quiz-arrival:{deckId}";

    // Held by the start of a quick poll and by the rule that closes one on leaving its slide (SW-619 C5), taken before any
    // database lock.
    public static string QuickPollLock(string deckId) => $"quick-poll:{deckId}";

    public static string QaRevision(string roundId) => $"qa-rev:{roundId}";

    public static string QaPublishLock(string deckId) => $"qa-publish:{deckId}";

    // Reactions.
    public static string Reactions(string sessionId, string part) => $"reactions:{sessionId}:{part}";

    public const string REACTION_SESSIONS = "reactions:sessions";

    public static string ReactionsLock(string sessionId) => $"reactions:{sessionId}";

    // Open responses.
    public static string OpenArrivalLock(string deckId) => $"open-arrival:{deckId}";

    // Captions.
    public static string Captions(string deckId) => $"captions:{deckId}";

    public const string CAPTION_DECKS = "captions:decks";

    public static string CaptionsHistory(string deckId, string group) => $"captions-history:{deckId}:{group}";

    public static string CaptionsLock(string deckId) => $"captions:{deckId}";
}

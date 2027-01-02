using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support;

// The K4 nullable and opaque paths of each screen in src/contracts/screens, for JsonShape.AssertMatches on the screen
// records and on the real responses that carry them. JsonShape checks names and value kinds only: a test of a real
// response still asserts its wire values itself (root-relative playUrl and link, absolute share link and mcpUrl, and
// lowercase enums such as "link" and "agent").
public static class ScreenShapes
{
    // What a template may leave out of a look (T7): a built-in has no logo pair and no versions, and an art has a generator
    // or a file, never both. Declared first: the options below are built from it.
    public static readonly IReadOnlyList<string> LookNullablePaths =
    [
        "look.logos.light", "look.logos.dark", "look.art.generator", "look.art.url", "look.templateVersion", "look.latestVersion",
    ];

    // What a built-in deck's look leaves null in a sample: the six above and its template's title art, which no built-in
    // has. The art above is derived from it, so a sample with a title art beside art "none" is one the server cannot send.
    public static readonly IReadOnlyList<string> BuiltInLookNullablePaths = ["look.template.titleArt", .. LookNullablePaths];

    public static readonly JsonShapeOptions DecksLibrary = new()
    {
        NullablePaths = ["decks[].subtitle", "decks[].lastChange", "sharedWithMe[].subtitle", "sharedWithMe[].lastChange", "sharedWithMe[].through", "sharedWithMe[].ownerAvatar.pictureUrl",
            "decks[].parentId", "decks[].folderId", "decks[].hiddenParentId", "sharedWithMe[].parentId", "sharedWithMe[].folderId"],
    };

    // The library's thumbnail (deck-cover.json): the first slide and the deep dives, in the play view's shapes.
    public static readonly JsonShapeOptions DeckCover = new()
    {
        NullablePaths =
        [
            "author", "parts[].caption", "parts[].mark", "slide", "slide.part", "deepDives[].part", "look.template.titleArt", "look.logo",
            .. LookNullablePaths,
        ],
        OpaquePaths = ["slide.slots", "deepDives[].slots"],
    };

    public static readonly JsonShapeOptions DecksTrash = new();

    // PUT /api/decks/{id}/parent (deck-move.json): a move out has no parent, and Undo and the notice are not always due.
    public static readonly JsonShapeOptions DeckMove = new() { NullablePaths = ["parentId", "previousParentId", "previousFolderId", "newAccess"] };

    public static readonly JsonShapeOptions DeckPage = new()
    {
        NullablePaths =
        [
            "author", "parts[].caption", "parts[].mark", "slides[].part", "slides[].headline", "slides[].notes", "activity[].tool", "activity[].avatar", "activity[].avatar.pictureUrl", "ownerAvatar.pictureUrl",
            // SW-886 K10: the deck page's own findings never name a language.
            "findings[].language",
            "look.template.titleArt", "look.logo", "look.chromeOverrides.tracker", "look.chromeOverrides.footer", "look.chromeOverrides.progress",
            "talkMinutes",
            "files.items[].note",
            .. LookNullablePaths,
        ],
        OpaquePaths = ["slides[].slots"],
    };

    // The files of a deck (deck-files.json): one member per answer. A file's note is null when it has none.
    public static readonly JsonShapeOptions DeckFiles = new() { NullablePaths = ["files.items[].note"] };

    // The play view (deck-play.json), also returned by the render API.
    public static readonly JsonShapeOptions DeckPlay = new()
    {
        NullablePaths =
        [
            "author", "parts[].caption", "parts[].mark", "slides[].part", "look.template.titleArt", "look.logo",
            .. LookNullablePaths,
        ],
        OpaquePaths = ["slides[].slots"],
    };

    // The print view (deck-print.json): the play view under "deck", and the results of the last talk.
    public static readonly JsonShapeOptions DeckPrint = new()
    {
        NullablePaths =
        [
            "deck.author", "deck.parts[].caption", "deck.parts[].mark", "deck.slides[].part", "deck.look.template.titleArt", "deck.look.logo",
            .. LookNullablePaths.Select(path => "deck." + path),
            "polls[].max", "polls[].correct", "qa",
        ],
        OpaquePaths = ["deck.slides[].slots"],
    };

    public static readonly JsonShapeOptions Looks = new() { NullablePaths = ["templates[].titleArt", "templates[].lockedPalette", "templates[].version", "templates[].owner"] };

    public static readonly JsonShapeOptions Card = new()
    {
        NullablePaths =
        [
            "kicker", "title", "subtitle", "author", "look.template.titleArt", "look.logo",
            .. LookNullablePaths,
        ],
    };

    public static readonly JsonShapeOptions Sharing = new() { NullablePaths = ["lastChange", "owner.avatar.pictureUrl", "people[].name", "people[].avatar", "people[].avatar.pictureUrl", "directory", "directory.lastRead", "inside", "inside.title"] };

    public static readonly JsonShapeOptions TeamSearch = new() { NullablePaths = ["directory", "directory.lastRead"] };

    public static readonly JsonShapeOptions TeamPeople = new() { NullablePaths = ["people[].name"] };

    // Everyone is null on a page.
    public static readonly JsonShapeOptions ItemSharing = new()
    {
        NullablePaths = ["everyone", "people[].name", "people[].avatar", "people[].avatar.pictureUrl", "directory", "directory.lastRead", "owner.avatar.pictureUrl"],
    };

    public static readonly JsonShapeOptions AdminDirectory = new() { NullablePaths = ["name", "lastSynced", "nextSync", "problem", "runs[].message"] };

    // GET /api/admin/backups (admin-backups.json): settings is null until saved, with one destination block of the two; a
    // running run has no took, size or files yet.
    public static readonly JsonShapeOptions AdminBackups = new()
    {
        NullablePaths =
        [
            "settings", "settings.destination.s3", "settings.destination.folder", "settings.destination.s3.endpointUrl",
            "settings.destination.s3.accessKeyId", "schedule.error", "schedule.text", "runs[].by", "runs[].took", "runs[].size",
            "runs[].files", "runs[].message",
        ],
    };

    // The other cases (admin-backups-folder.json): a folder, a bad schedule and files that are in S3, so not counted.
    public static readonly JsonShapeOptions AdminBackupsFolder = new()
    {
        NullablePaths = ["settings", "settings.destination.s3", "schedule.text", "runs[].by", "runs[].size", "runs[].files", "runs[].message"],
    };

    public static readonly JsonShapeOptions Profile = new() { NullablePaths = ["identity.avatar.pictureUrl", "identity.colour", "account.timeZone", "agents[].lastUsedLabel"] };

    public static readonly JsonShapeOptions Me = new() { NullablePaths = ["pictureUrl", "avatar.pictureUrl", "timeZone", "usage"] };

    public static readonly JsonShapeOptions AdminUsers = new() { NullablePaths = ["users[].pictureUrl", "users[].avatar.pictureUrl", "users[].changedLabel", "users[].changedBy"] };

    // SW-943 K9: GET /api/admin/translations and every write's answer (admin-translations.json). There is no default when
    // none is set; p50 and p95 are null with no translated live call in the hour; the licence is optional; a pair's
    // effective model and a cell's model are null when nothing translates it; changedBy is null for a seeded row or a
    // person no longer found. An OpenRouter entry's credit is null until a key check has answered, its hint is null unless
    // an admin can fix why it is down, and its adder is null when unknown (SW-1261 C5); the second sample
    // (admin-translations-openrouter.json) is the one state where all three are set.
    public static readonly JsonShapeOptions AdminTranslations = new()
    {
        NullablePaths =
        [
            "defaultModelId", "models[].p50Ms", "models[].p95Ms", "models[].licence", "pairs[].effectiveModelId", "pairs[].changedBy",
            "routes[].modelId", "openRouterModels[].creditLeft", "openRouterModels[].healthHint", "openRouterModels[].addedBy",
        ],
    };

    // SW-943 K9: POST /api/admin/translations/try (admin-translations-try.json). Text is null unless translated, and the
    // model is null when none was resolved.
    public static readonly JsonShapeOptions AdminTranslationsTry = new() { NullablePaths = ["text", "modelId"] };

    // SW-4's presenter view (presenter.json, P3): the play view's paths plus each slide's notes and headline, and the
    // deck's talk length. screenCaptions.language is null while the big screen shows the words as heard.
    public static readonly JsonShapeOptions Presenter = new()
    {
        NullablePaths =
        [
            "screenCaptions.language", "author", "parts[].caption", "parts[].mark", "slides[].part", "slides[].notes", "slides[].headline", "talkMinutes", "look.template.titleArt", "look.logo",
            .. LookNullablePaths,
        ],
        OpaquePaths = ["slides[].slots"],
    };

    // The phone's pick page (presentations.json, P4).
    // inControl is null while no phone holds control (SW-884 D40).
    public static readonly JsonShapeOptions Presentations = new() { NullablePaths = ["presentations[].inControl"] };

    // The presentation state (src/contracts/presentation-state.json, P1), one level above the screens: the
    // "presentationState" hub message and JoinPresentation's state. Check it with
    // JsonShape.AssertMatches(actual, ScreenShapes.PresentationStateFile, ScreenShapes.PresentationState).
    public static string PresentationStateFile => Path.Combine(JsonShape.ScreensDirectory(), "..", "presentation-state.json");

    public static readonly JsonShapeOptions PresentationState = new() { NullablePaths = ["talkMinutes"] };

    // The countdown's shapes (countdown.json, SW-614 C2 to C4), one sample each: no nulls, a field with nothing to say is
    // left off.
    public static readonly JsonShapeOptions Countdown = new();

    // The preview page (page-preview.json, SW-1720 C7). Template is null only for a preview that has had no run.
    public static readonly JsonShapeOptions PagePreview = new()
    {
        NullablePaths = ["pageId", "template", "slides[].notes", "slides[].error", "slides[].picture"],
    };

    // SW-5's guest view (guest.json, J3). The file holds three samples, "live", "lobby" and "ended"; check a real response
    // against one sample with JsonShape.AssertMatches(actual, sample, "guest.json", ScreenShapes.Guest). The lobby and ended
    // samples are null where a live guest has a slide, so they are checked as the same shape with these paths nullable.
    public static readonly JsonShapeOptions Guest = new()
    {
        NullablePaths =
        [
            "deckUrl", "state.current", "state.activity", "state.room", "state.room.round", "look.logo", "look.template.titleArt",
            .. LookNullablePaths,
            // SW-883 K5: null while translations are off.
            "state.language", "translations",
        ],
        OpaquePaths = ["state.current.slots"],
    };

    // The same paths for the whole file, which JsonShape checks against itself. Each sample's look is a built-in's.
    public static readonly JsonShapeOptions GuestFile = new()
    {
        NullablePaths =
        [
            "live.state.activity", "lobby.deckUrl", "lobby.state.current", "lobby.state.activity", "lobby.state.room",
            "ended.state.current", "ended.state.activity", "ended.state.room",
            .. BuiltInLookNullablePathsUnder("live."), .. BuiltInLookNullablePathsUnder("lobby."), .. BuiltInLookNullablePathsUnder("ended."),
            // SW-883 K5: the lobby and ended samples show translations off.
            "lobby.state.language", "lobby.translations", "ended.state.language", "ended.translations",
        ],
        OpaquePaths = ["live.state.current.slots"],
    };

    // The live view (live.json, J2): GET, POST and DELETE-less reads of /api/decks/{id}/live. sessionId is null when live is false.
    // readingIn is null while translations are off or the deck is not live (SW-886 K11). screenCaptions.language is null while
    // the big screen shows the words as heard.
    public static readonly JsonShapeOptions Live = new() { NullablePaths = ["sessionId", "readingIn", "screenCaptions.language"] };

    // The audience events (audience-events.json, J4): one sample of each, as properties named by the event type. The state
    // sample is a live one, so a lobby or ended state is checked with current and activity nullable.
    public static readonly JsonShapeOptions AudienceEvents = new()
    {
        NullablePaths =
        [
            "audienceState.activity", "audienceState.room", "audienceState.room.round", "pollTally.counts", "pollControl.control.round",
            "pollControl.control.settings.max", "pollControl.control.settings.correct", "questionControl.control.round",
            "questionControl.control.here", "questionControl.control.onScreen", "questionControl.control.questions[].name",
            // SW-944 C8: null when the question was asked in the speaker's language.
            "questionControl.control.questions[].fromLanguage",
            // SW-883 K5: null while translations are off.
            "audienceState.language",
            // SW-886 K11: null when translations were turned off.
            "readingIn.counts",
            // SW-884 L2: the live sample has no pause reason.
            "captionsState.pausedBy", "captionsState.speakerName",
        ],
        OpaquePaths = ["audienceState.current.slots"],
    };

    // One event's own paths, for a frame checked against a single sample: AudienceState or an event with no nulls. Room is
    // null outside live (SW-9 Q3); its round is null with questions off.
    public static readonly JsonShapeOptions AudienceState = new()
    {
        NullablePaths = ["current", "activity", "room", "room.round", "language"],
        OpaquePaths = ["current.slots"],
    };

    // SW-6's poll shapes (V4, V5, V9). Each file holds named samples; the one with no nulls is the one to check a real value
    // against: poll-activity.json "answerShown", guest-poll.json "answered", poll-control.json "closed". A sample that is
    // null at a path can't tell JsonShape the kind, so a real value with a non-null there fails against it.

    // A PollActivity (poll-activity.json, V5), and audienceState.activity for a poll. Round is null in draft, Max unless
    // pick is upTo, Correct until the answer is shown.
    public static readonly JsonShapeOptions PollActivity = new() { NullablePaths = ["round", "max", "correct"] };

    // GET /api/join/{code}/poll and the 409's "current" (guest-poll.json, V5).
    public static readonly JsonShapeOptions GuestPoll = new()
    {
        NullablePaths = ["activity", "mine", "tally", "activity.round", "activity.max", "activity.correct", "tally.counts"],
    };

    // A pollTally event on its own (audience-events.json "pollTally"): counts are null while hidden from the receiver.
    public static readonly JsonShapeOptions PollTally = new() { NullablePaths = ["counts"] };

    // A PollControlView (poll-control.json, V4): every poll route's response and the pollControl event's "control".
    public static readonly JsonShapeOptions PollControl = new() { NullablePaths = ["round", "settings.max", "settings.correct"] };

    // The answer route's bodies (poll-answer.json, V5): the request, the 200, the 409 and the error bodies.
    public static readonly JsonShapeOptions PollAnswer = new()
    {
        NullablePaths =
        [
            "stale.current.activity", "stale.current.mine", "stale.current.tally", "stale.current.activity.round",
            "stale.current.activity.max", "stale.current.activity.correct", "stale.current.tally.counts",
        ],
    };

    // Each record that carries a clock while a round with a limit is open (round-clock.json). The nulls are those the same
    // records have without a limit.
    public static readonly JsonShapeOptions RoundClock = new()
    {
        NullablePaths =
        [
            "pollActivity.correct", "pollControl.settings.max", "pollControl.settings.correct", "events.audienceState.activity.correct",
            "events.pollControl.control.settings.max", "events.pollControl.control.settings.correct",
        ],
        OpaquePaths = ["events.audienceState.current.slots"],
    };

    // get_poll_results (poll-results.json, V9).
    public static readonly JsonShapeOptions PollResults = new();

    private static readonly JsonShapeOptions _pollActivityFile = new()
    {
        NullablePaths = ["draft.round", "draft.max", "draft.correct", "open.correct", "closed.max", "closed.correct"],
    };

    private static readonly JsonShapeOptions _guestPollFile = new()
    {
        NullablePaths =
        [
            "hidden.activity.max", "hidden.activity.correct", "hidden.tally.counts",
            "notAnswered.activity.correct", "notAnswered.mine", "notAnswered.tally.counts",
            "noPoll.activity", "noPoll.mine", "noPoll.tally",
            "notOpen.activity.round", "notOpen.activity.max", "notOpen.activity.correct", "notOpen.mine", "notOpen.tally",
            "joinedLate.activity.max", "joinedLate.activity.correct", "joinedLate.mine",
        ],
    };

    private static readonly JsonShapeOptions _pollControlFile = new()
    {
        NullablePaths = ["draft.round", "draft.settings.max", "draft.settings.correct", "open.settings.max", "open.settings.correct"],
    };

    // SW-10's question-type messages (questions.json, C5; "Question" alone above means Q&A): check a real value against that message of the sample for its type,
    // such as scales.activity. A ranking that looks for a winner has its own sample, rankingWinner. Both bodies of
    // "answer" hold no nulls and need no options.
    public static readonly JsonShapeOptions PollQuestionActivity = new()
    {
        NullablePaths = [.. PollActivity.NullablePaths, "ask.minLabel", "ask.maxLabel"],
    };

    // Averages are null while nobody has answered; runoff while there are no ballots, and its votes once an item is out. A
    // grid's idea nobody placed has a null row, and the middle guess and the busiest spot are null while nobody answered.
    public static readonly JsonShapeOptions PollQuestionControl = new()
    {
        NullablePaths =
        [
            .. PollControl.NullablePaths, "ask.minLabel", "ask.maxLabel", "results.rows[].average", "results.runoff",
            "results.runoff.winner", "results.runoff.counts[].votes[]", "results.rows[]", "results.middle", "results.busiest",
        ],
    };

    // room is null while the receiver may not see results (scales.hiddenTally), and one of its numbers while there is none.
    public static readonly JsonShapeOptions PollQuestionTally = new() { NullablePaths = [.. PollTally.NullablePaths, "room", "room[]"] };

    public static readonly JsonShapeOptions PollQuestionGuestView = new()
    {
        NullablePaths = [.. GuestPoll.NullablePaths, "activity.ask.minLabel", "activity.ask.maxLabel", "tally.room", "tally.room[]"],
    };

    // A question's entry in the print view's polls (C10). The nulls of its ask and results are the control's.
    public static readonly JsonShapeOptions PollQuestionPrint = new()
    {
        NullablePaths =
        [
            "max", "correct", "ask.minLabel", "ask.maxLabel", "results.rows[].average", "results.runoff",
            "results.runoff.winner", "results.runoff.counts[].votes[]", "results.rows[]", "results.middle", "results.busiest",
        ],
    };

    private static readonly JsonShapeOptions _questionsFile = new()
    {
        NullablePaths =
        [
            .. new[] { "scales", "ranking", "rankingWinner", "points", "grid", "guess", "guessShown", "pin" }.SelectMany(sample => new[]
            {
                "activity.max", "activity.correct", "control.settings.max", "control.settings.correct", "tally.counts",
                "guestView.activity.max", "guestView.activity.correct", "guestView.tally.counts", "print.max", "print.correct",
            }.Select(path => $"{sample}.{path}")),
            // A grid, a guess and a pin send phones no numbers (C5).
            .. new[] { "grid", "guess", "guessShown", "pin" }.SelectMany(sample => new[] { $"{sample}.tally.room", $"{sample}.guestView.tally.room" }),
            "scales.hiddenTally.counts", "scales.hiddenTally.room", "ranking.control.results.runoff", "ranking.print.results.runoff",
            "rankingWinner.control.results.runoff.counts[].votes[]", "rankingWinner.print.results.runoff.counts[].votes[]",
        ],
    };

    // SW-9's Q&A shapes (Q1, Q4 to Q7, Q10). As with the poll files, check a real value against the sample with no nulls:
    // qa-room.json "open", guest-questions.json "view", qa-control.json "live". A question's name is null when anonymous.

    // A QaRoom (qa-room.json, Q1): audienceState.room while live, and GuestQuestionsView.room. Round is null with questions off.
    public static readonly JsonShapeOptions QaRoom = new() { NullablePaths = ["round"] };

    // GET /api/join/{code}/questions (guest-questions.json "view", Q4), and the stale vote's "current".
    // original is null unless the question is translated; sentAs only on the asker's own question when it isn't in the speaker's
    // language, and its text is null until the translation is stored (C8).
    public static readonly JsonShapeOptions GuestQuestions = new()
    {
        NullablePaths = ["room.round", "questions[].name", "questions[].original", "questions[].sentAs", "questions[].sentAs.text"],
    };

    // The "created" body of the ask route (question-ask.json, Q4, C8): the asker's question, whose original is always null (a new
    // question is not translated yet) and whose sentAs is null in the stub and pending, with no text, once it is real.
    public static readonly JsonShapeOptions QuestionAskCreated = new()
    {
        NullablePaths = ["question.name", "question.original", "question.sentAs", "question.sentAs.text"],
    };

    // The ask route's bodies (question-ask.json, Q4): the request (name null for anonymous), the 201, and the error bodies.
    public static readonly JsonShapeOptions QuestionAsk = new()
    {
        NullablePaths = ["request.name", .. QuestionAskCreated.NullablePaths.Select(path => "created." + path)],
    };

    // The 409 of a stale vote (question-votes.json "stale", Q4): its "current" is a GuestQuestionsView.
    public static readonly JsonShapeOptions QuestionVotesStale = new()
    {
        NullablePaths = [.. GuestQuestions.NullablePaths.Select(path => "current." + path)],
    };

    // The votes route's bodies (question-votes.json, Q4): the request, the 200, the 409 and the error bodies.
    public static readonly JsonShapeOptions QuestionVotes = new()
    {
        NullablePaths = [.. QuestionVotesStale.NullablePaths.Select(path => "stale." + path)],
    };

    // The withdraw route's refusal bodies (question-withdraw.json, C8): { "error": code }, no nulls.
    public static readonly JsonShapeOptions QuestionWithdraw = new();

    // A QaControlView (qa-control.json "live", Q6): every Q&A presenter route's response and the questionControl event's
    // "control". Round, here and onScreen are null when not live.
    public static readonly JsonShapeOptions QaControl = new() { NullablePaths = ["round", "here", "onScreen", "questions[].name", "questions[].fromLanguage"] };

    // A DeckFeedbackView (deck-feedback.json, SW-2080): every feedback route's response and the feedbackChanged event's
    // view. A thread's or reply's rejectionReason is null unless it was rejected.
    public static readonly JsonShapeOptions Feedback = new() { NullablePaths = ["slides[].threads[].rejectionReason", "slides[].threads[].replies[].rejectionReason"] };

    // deck-checks.json (SW-3 K2): the error is null in the sample, so error strings are asserted directly, not through JsonShape.
    // The Translations card (translations.json, SW-886 K7). A complete language has no missing or out-of-date slides, so
    // both lists of slide numbers may be empty in the first language and filled in a later one.
    public static readonly JsonShapeOptions Translations = new() { OpaquePaths = ["languages[].missingSlides", "languages[].staleSlides"] };

    // A finding's language is null while translations are off (SW-886 K10).
    public static readonly JsonShapeOptions DeckChecks = new() { NullablePaths = ["error", "findings[].language"] };

    // get_questions (questions-report.json, Q10).
    public static readonly JsonShapeOptions QuestionsReport = new() { NullablePaths = ["sessions[].questions[].name"] };

    // A questionTally event on its own (audience-events.json, Q5): no nulls.
    public static readonly JsonShapeOptions QuestionTally = new();

    // A reactions event on its own (audience-events.json, Q7): no nulls.
    public static readonly JsonShapeOptions ReactionsBurst = new();

    // A wordCloud or openText event on its own (audience-events.json, SW-8): no nulls; round is left out in draft.
    public static readonly JsonShapeOptions OpenResponseEvent = new();

    // A guest's word-cloud or open-text view, a submit body or its stored reply (word-cloud.json, open-text.json): no nulls.
    public static readonly JsonShapeOptions GuestResponse = new();

    // The presenter's open-response control view (open-response-control.json): no nulls.
    public static readonly JsonShapeOptions OpenResponseControl = new();

    // GET /api/auth/device-sessions (device-sessions.json, K4): no nulls.
    public static readonly JsonShapeOptions DeviceSessions = new();

    // POST /api/auth/device-sessions/codes (device-session-code.json, K4): no nulls.
    public static readonly JsonShapeOptions DeviceSessionCode = new();

    // POST /api/auth/device-sessions/exchange (device-session-exchange.json, K4): only me's nulls, as GET /api/me has them.
    public static readonly JsonShapeOptions DeviceSessionExchange = new() { NullablePaths = ["me.pictureUrl", "me.avatar.pictureUrl", "me.timeZone"] };

    // SW-884 live speech (T0J). The root-level samples sit one level above the screens, like PresentationStateFile.
    private static string ContractFile(string name) => Path.Combine(JsonShape.ScreensDirectory(), "..", name);

    // L1: SendCaption's CaptionSegment (caption-segment.json "partial" and "final"): no nulls.
    public static string CaptionSegmentFile => ContractFile("caption-segment.json");

    public static readonly JsonShapeOptions CaptionSegment = new();

    // L1: SetCaptions' CaptionsUpdate (captions-update.json "live", "pausedBySpeaker", "off"). PausedBy is null unless paused.
    public static string CaptionsUpdateFile => ContractFile("captions-update.json");

    public static readonly JsonShapeOptions CaptionsUpdate = new() { NullablePaths = ["live.pausedBy", "off.pausedBy"] };

    // D40: the "presentationControl" hub event and TakeControl's ControlTaken (presentation-control.json): no nulls in
    // the sample, which shows a held presentation; ClientId and Name are null when no phone holds control.
    public static string PresentationControlFile => ContractFile("presentation-control.json");

    public static readonly JsonShapeOptions PresentationControl = new() { NullablePaths = ["presentationControl.clientId", "presentationControl.name", "controlTaken.control.clientId", "controlTaken.control.name", "controlTaken.captions.pausedBy", "controlTaken.captions.speakerName"] };

    // L2: one caption or captionsState event per variant (captions.json). PausedBy is null while live or reconnecting; the
    // variants here are reconnecting and the paused ones, so only reconnecting leaves it null.
    public static readonly JsonShapeOptions Captions = new() { NullablePaths = ["pausedLeftApp.speakerName", "pausedHandedOver.speakerName", "reconnecting.pausedBy", "reconnecting.speakerName"] };

    // L4: GET /api/speech/models (speech-models.json): the VAD model has no languages, an empty list, and no nulls.
    public static readonly JsonShapeOptions SpeechModels = new() { NullablePaths = ["models[].licence"] };

    // L5: GET /api/admin/speech and every write's answer (admin-speech.json). A row delivered as heard has no translation
    // model and no translate times.
    public static readonly JsonShapeOptions AdminSpeech = new()
    {
        NullablePaths =
        [
            "models[].licence", "latency[].translateModelId", "latency[].sttP50Ms", "latency[].translateP50Ms", "latency[].translateP95Ms",
            "latency[].sendP50Ms", "latency[].sendP95Ms",
        ],
    };

    // SW-1462 C4: GET /api/admin/translation-log and both clears (admin-translation-log.json): no nulls.
    public static readonly JsonShapeOptions AdminTranslationLog = new();

    // SW-1462 C4: one talk's log (admin-translation-log-talk.json). Row 0 of the sample has every nullable path set; a line
    // that was never revised or cleaned has no revised text and no cleanup outcome, and a line sent as heard has no model.
    public static readonly JsonShapeOptions AdminTranslationLogTalk = new()
    {
        NullablePaths =
        [
            "lines[].heard", "lines[].cleaned", "lines[].revised", "lines[].cleanupOutcome", "lines[].deliveries[].text", "lines[].deliveries[].model",
        ],
    };

    // SW-1462 C3: GET /api/decks/{id}/captions/log (captions-log-status.json): no nulls.
    public static readonly JsonShapeOptions CaptionsLogStatus = new();

    // L6: POST /api/auth/device-sessions/pairings (pairing.json): no nulls.
    public static readonly JsonShapeOptions Pairing = new();

    // L6 as amended (D39): POST /api/auth/device-sessions/pair answers SW-946's exchange body unchanged; pair-exchange.json
    // is a byte copy of device-session-exchange.json.
    public static readonly JsonShapeOptions PairExchange = DeviceSessionExchange;

    // L7: POST /api/decks/{id}/speaker-view (speaker-view-token.json): no nulls.
    public static readonly JsonShapeOptions SpeakerViewToken = new();

    private static readonly JsonShapeOptions _qaRoomFile = new() { NullablePaths = ["off.round"] };

    private static readonly JsonShapeOptions _guestQuestionsFile = new()
    {
        NullablePaths =
        [
            .. new[] { "view", "ownHidden", "translated", "pending", "failed", "ownSentAs", "ownSentAsFailed" }.SelectMany(example => new[]
            {
                $"{example}.room.round", $"{example}.questions[].name", $"{example}.questions[].original", $"{example}.questions[].sentAs",
                $"{example}.questions[].sentAs.text",
            }),
        ],
    };

    private static readonly JsonShapeOptions _qaControlFile = new()
    {
        NullablePaths =
        [
            "notLive.round", "notLive.here", "notLive.onScreen",
            .. new[] { "live", "notLive", "fromLanguage", "notTranslated" }.SelectMany(example => new[] { $"{example}.questions[].name", $"{example}.questions[].fromLanguage" }),
        ],
    };

    // A sample that carries a built-in deck's look, checked against itself: only what a built-in leaves null in a look
    // may be null (T7), under the look's place in the file.
    private static JsonShapeOptions BuiltInLookFile(string under = "", params string[] extra) => new()
    {
        NullablePaths = [.. BuiltInLookNullablePathsUnder(under), .. extra],
        OpaquePaths = ["slides[].slots"],
    };

    private static IReadOnlyList<string> BuiltInLookNullablePathsUnder(string prefix) => BuiltInLookNullablePaths.Select(path => prefix + path).ToList();

    // SW-11's quiz (quiz.json, C10): the three messages of one state, each on its own. A sample that is null at a path
    // can't tell JsonShape the kind, so check a real value against the sample of its own state.
    private static readonly string[] _quizActivityNulls = ["round", "max", "correct", "quiz.question", "quiz.kind", "quiz.phase", "quiz.opensInMs"];

    public static readonly JsonShapeOptions QuizAudienceState = new()
    {
        NullablePaths = ["room", "language", "activity", .. _quizActivityNulls.Select(path => "activity." + path)],
        OpaquePaths = ["current.slots"],
    };

    public static readonly JsonShapeOptions QuizGuestView = new()
    {
        NullablePaths =
        [
            "mine", "tally", "quiz.name", "quiz.fromQuestion", "quiz.points", "quiz.place", "quiz.moved", "quiz.right", "quiz.timeMs",
            "quiz.gained", "quiz.answer", .. _quizActivityNulls.Select(path => "activity." + path),
        ],
    };

    // The pollControl event of a quiz; its "control" is a PollControlView.
    public static readonly JsonShapeOptions QuizControl = new()
    {
        NullablePaths =
        [
            .. new[]
            {
                "round", "settings.max", "settings.correct", "quiz.question", "quiz.kind", "quiz.phase", "quiz.opensInMs", "quiz.correct",
                "quiz.gotRight", "quiz.board", "quiz.board.climber", "quiz.board.rows[].moved", "quiz.podium", "quiz.podium.rows[].moved", "quiz.lead",
            }.Select(path => "control." + path),
        ],
    };

    // quiz.json: every state holds the three messages above.
    private static JsonShapeOptions QuizFile()
    {
        var example = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quiz.json"));
        using var document = JsonDocument.Parse(example);
        var states = document.RootElement.GetProperty("states").EnumerateObject().Select(state => $"states.{state.Name}.").ToList();
        return new JsonShapeOptions
        {
            NullablePaths =
            [
                .. states.SelectMany(state => QuizAudienceState.NullablePaths.Select(path => state + "audienceState." + path)),
                .. states.SelectMany(state => QuizGuestView.NullablePaths.Select(path => state + "guestView." + path)),
                .. states.SelectMany(state => QuizControl.NullablePaths.Select(path => state + "pollControl." + path)),
                .. QuizGuestView.NullablePaths.Select(path => "answer.late.current." + path),
            ],
            OpaquePaths = [.. states.SelectMany(state => QuizAudienceState.OpaquePaths.Select(path => state + "audienceState." + path))],
        };
    }

    // GET /api/decks/{id}/quiz-results and .../{run} (quiz-results.json "list" and "run", C14). A player who sent no
    // answer has a null pick and time.
    public static readonly JsonShapeOptions QuizResults = new() { NullablePaths = ["run.people[].answers[].pick", "run.people[].answers[].elapsedMs"] };

    // The results routes (talk-results.json "list", "talk" and "answers", SW-12 K2, K5). Each kind of round has its own
    // answers, so nothing inside one is compared here: TalkResultsShapeTests reads every one into its record.
    public static readonly JsonShapeOptions TalkResults = new()
    {
        NullablePaths = ["talk.averageAnswered", "talk.questions[].slide", "talk.questions[].slideId", "answers.next"],
        OpaquePaths = ["talk.questions[].rounds[].answers"],
    };

    // quiz-actions.json (C7, C8): the bodies of the quiz's routes. Nothing in them is null.
    public static readonly JsonShapeOptions QuizActions = new();

    // quick-polls.json (SW-619 C2, C3, C4, C9, C10, C11): every quick poll sample, keyed by state and preset.
    private static JsonShapeOptions QuickPollsFile()
    {
        string[] presets = ["yesNo", "yesNoNotSure", "agree", "rating", "abcd", "number"];
        string[] states = ["open", "hidden", "closed"];
        var views = states.SelectMany(state => presets.Select(preset => $"{state}.{preset}.poll."))
            .Concat(["small.poll.", "newRound.poll.", "dismissed.poll.", "saved.waiting.poll.", "saved.slide.poll."]);
        string[] openStates = ["open", "closed", "blank", "newRound"];
        string[] openPresets = ["cloud", "text"];
        var activities = states.SelectMany(state => presets.Select(preset => $"activity.{state}.{preset}."));
        var openActivities = openPresets.SelectMany(preset => openStates.Select(state => $"quickOpen.{preset}.activity.{state}."));
        string[] viewNulls = ["round", "settings.max", "settings.correct", "ask.minLabel", "ask.maxLabel"];
        string[] activityNulls = ["max", "correct", "ask.minLabel", "ask.maxLabel"];
        return new()
        {
            NullablePaths =
            [
                .. views.SelectMany(view => viewNulls.Select(path => view + path)),
                .. activities.SelectMany(activity => activityNulls.Select(path => activity + path)),
                .. openActivities.SelectMany(activity => new[] { activity + "max", activity + "correct" }),
                "items.none.savedSlide", "items.waiting.savedSlide", "items.slide.savedSlide", "list.polls[].savedSlide", "emptyList.playedOn",
                "quickOpen.items.cloud.savedSlide", "quickOpen.items.text.savedSlide",
            ],
        };
    }

    // The nullable and opaque paths for each screen file when JsonShapeTests checks a sample against itself. A file with
    // no entry is checked with slides[].slots opaque, which is every play-shaped screen. The six deck samples show a
    // built-in deck as the server sends it, so their looks hold a built-in's nulls.
    public static JsonShapeOptions SelfCheckOf(string file) => file switch
    {
        "quiz-actions.json" => QuizActions,
        "quick-polls.json" => QuickPollsFile(),
        "deck-play.json" or "presenter.json" => BuiltInLookFile("", "parts[].caption", "parts[].mark"),
        "deck-page.json" => BuiltInLookFile("", "parts[].caption", "parts[].mark", "findings[].language", "activity[].tool", "activity[].avatar", "files.items[].note"),
        "deck-files.json" => DeckFiles,
        "decks-library.json" => DecksLibrary,
        "decks-trash.json" => DecksTrash,
        "deck-move.json" => DeckMove,
        "countdown.json" => Countdown,
        "card.json" => BuiltInLookFile(),
        "page-preview.json" => PagePreview,
        "deck-print.json" => DeckPrint,
        "deck-checks.json" => DeckChecks,
        "translations.json" => Translations,
        "look-change.json" => BuiltInLookFile("response."),
        "guest.json" => GuestFile,
        "audience-events.json" => AudienceEvents,
        "poll-activity.json" => _pollActivityFile,
        "guest-poll.json" => _guestPollFile,
        "poll-control.json" => _pollControlFile,
        "poll-answer.json" => PollAnswer,
        "poll-results.json" => PollResults,
        "round-clock.json" => RoundClock,
        "quiz.json" => QuizFile(),
        "quiz-results.json" => QuizResults,
        "talk-results.json" => TalkResults,
        "questions.json" => _questionsFile,
        "qa-room.json" => _qaRoomFile,
        "guest-questions.json" => _guestQuestionsFile,
        "question-ask.json" => QuestionAsk,
        "question-votes.json" => QuestionVotes,
        "qa-control.json" => _qaControlFile,
        "questions-report.json" => QuestionsReport,
        "question-withdraw.json" => QuestionWithdraw,
        "captions.json" => Captions,
        "speech-models.json" => SpeechModels,
        "admin-speech.json" => AdminSpeech,
        "admin-translation-log.json" => AdminTranslationLog,
        "admin-translation-log-talk.json" => AdminTranslationLogTalk,
        "captions-log-status.json" => CaptionsLogStatus,
        "pairing.json" => Pairing,
        "pair-exchange.json" => PairExchange,
        "speaker-view-token.json" => SpeakerViewToken,
        "presentations.json" => Presentations,
        "sharing.json" => Sharing,
        "team-search.json" => TeamSearch,
        "team-people.json" => TeamPeople,
        "item-sharing.json" => ItemSharing,
        "admin-directory.json" => AdminDirectory,
        "admin-backups.json" => AdminBackups,
        "admin-backups-folder.json" => AdminBackupsFolder,
        "deck-cover.json" => DeckCover,
        "deck-feedback.json" => Feedback,
        "profile.json" => Profile,
        "admin-translations.json" or "admin-translations-openrouter.json" => AdminTranslations,
        "admin-translations-try.json" => AdminTranslationsTry,
        TemplateScreenShapes.TEMPLATES_FILE => TemplateScreenShapes.Templates,
        TemplateScreenShapes.EDITOR_FILE => TemplateScreenShapes.Editor,
        TemplateScreenShapes.LAYOUT_REVIEW_FILE => TemplateScreenShapes.LayoutReview,
        TemplateScreenShapes.PUBLIC_FILE => TemplateScreenShapes.Public,
        PlaybookScreenShapes.LIST_FILE => PlaybookScreenShapes.List,
        PlaybookScreenShapes.EDITOR_FILE => PlaybookScreenShapes.Editor,
        PlaybookScreenShapes.JOINED_FILE => PlaybookScreenShapes.Joined,
        PageScreenShapes.LIST_FILE => PageScreenShapes.List,
        PageScreenShapes.EDITOR_FILE => PageScreenShapes.Editor,
        _ => new JsonShapeOptions { OpaquePaths = ["slides[].slots"] },
    };
}

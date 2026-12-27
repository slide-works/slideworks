using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// Names (C8, C7's players and rename). Implemented by QuizPlayers; per request. Callers: GuestQuizNames (a guest's name and
// suggestion, after it has checked the code limit, the cookie and the seat), QuizController (list, rename), and
// IQuizGuestViews and PollAnswers (EnsureAsync). No caller holds a lock, and this takes neither the deck lock nor a round
// lock: the unique indexes decide races. Never called from inside the answer writer's transaction.
//
// A change the room can see (a new row, a new name) raises the Revision of the session's current runs ("Revision =
// Revision + 1" in the database, never a tracked save) and calls IQuizChanges.Changed for their quiz slides, found from the
// session where a method isn't given them. It never publishes. A refusal writes nothing, raises nothing and marks nothing.
//
// The player's row is committed first; each current run is then raised on its own, so no write here holds a run row beside
// anything else. A failure in between loses that raise until the next change, or until the guest sends the name again.
//
// FromQuestion is set for every player when the row is made, however the name came: 1 on the start screen, k on question k,
// null on a board or the winners, and null when no quiz is on screen.
public interface IQuizPlayers
{
    // Sets the guest's name. A new row's FromQuestion is worked out here from what is on screen (above). Accepted with the stored name (setting one's own name again included), or Taken with a free
    // suggestion. BadRequestException name_required, name_too_long or name_refused; TooManyRequestsException
    // too_many_attempts after 10 tries a minute for a guest.
    Task<QuizNameResult> SetNameAsync(string deckId, Guid sessionId, string guestId, string? name);

    // A name not in use in the session. Stores nothing. TooManyRequestsException too_many_attempts after 30 a minute.
    Task<string> SuggestAsync(Guid sessionId, string guestId);

    // The guest's player row, untracked: the one they have, unchanged, or a new one with a suggested name, Assigned true and
    // FromQuestion = question, which the caller gives by the rule above (1 on the start screen, k on question k, null on a
    // board or the winners). Two calls at once make one row. It has no limit of its own and refuses nothing.
    Task<QuizPlayer> EnsureAsync(Guid sessionId, string guestId, int? question);

    // The live session's players, newest first, 200 at most. NotFoundException for a slide that isn't a quiz,
    // ConflictException not_live without a live session.
    Task<QuizPlayerList> ListAsync(string deckId, int slide);

    // Gives the player a suggested name, keeps the old one's key in RefusedKeys and sets Renamed; points stay. Returns
    // IQuizViews.ControlAsync's view. NotFoundException for a slide that isn't a quiz, then ConflictException not_live, then
    // NotFoundException for a player that isn't one of the live session's (or isn't a Guid).
    Task<PollControlView> RenameAsync(string deckId, int slide, string player);
}

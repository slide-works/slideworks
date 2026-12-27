namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The "quiz" of a GuestPollView (quiz.json, C10): this guest's own part and nobody else's. Name is null until they have
// one, and FromQuestion with it. Of is the number of players. Points, Place, Moved, Right (how many they got right),
// TimeMs and Gained (the points from the last question) are null until the answer to the last closed question is shown or
// a board or later step is on screen, and null again during winners until all three places are revealed. Answer is null
// until this guest has answered the question on screen.
public sealed record QuizGuest(
    string? Name,
    bool Assigned,
    bool Renamed,
    int? FromQuestion,
    int? Points,
    int? Place,
    int Of,
    int? Moved,
    int? Right,
    int? TimeMs,
    int? Gained,
    QuizGuestAnswer? Answer);

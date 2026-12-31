namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// The codes a refused quick poll action gives (C2), each as a ConflictException and a 409 { "error": code }, and the 404's
// words. quick-polls.json holds a sample of each.
public static class QuickPollRefusals
{
    // No live session.
    public const string NOT_LIVE = "not_live";

    // Start names a slide that isn't the presenter's.
    public const string SLIDE_MOVED = "slide_moved";

    // Start on a slide with a question of its own.
    public const string SLIDE_HAS_QUESTION = "slide_has_question";

    // Start while a quick poll is open.
    public const string QUICK_POLL_OPEN = "quick_poll_open";

    // The action isn't allowed in the quick poll's phase.
    public const string WRONG_PHASE = "wrong_phase";

    // Reveal while the room already sees the results.
    public const string ALREADY_VISIBLE = "already_visible";

    // Save a quick poll nobody answered.
    public const string NO_ANSWERS = "no_answers";

    // Save while its slide exists or is waiting.
    public const string ALREADY_SAVED = "already_saved";

    // The 404 for an id that isn't this deck's.
    public const string NOT_FOUND = "Quick poll not found";
}

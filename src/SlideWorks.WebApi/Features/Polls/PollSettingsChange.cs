namespace SlideWorks.WebApi.Features.Polls;

// update_poll's arguments as the tool bound them: each is null when left out, which keeps the poll's current value. The
// three enums come as their wire names, as set_sharing's level does. Correct 0 clears the correct answer, since null
// means left out. Limit is the time limit in seconds, and 0 removes it in the same way. Answer is a guess's real number, where 0 is a real number, so ClearAnswer is what removes it.
public sealed record PollSettingsChange(string? Pick, int? Max, string? Results, int? Correct, string? Opens, string? Answers = null,
    int? Answer = null, bool ClearAnswer = false, int? Limit = null)
{
    // Whether the time limit is all that was given. That alone can change while a round is open, because the round keeps
    // the limit it opened with.
    public bool OnlyLimit => Limit != null && this == new PollSettingsChange(null, null, null, null, null, Limit: Limit);
}

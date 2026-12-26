namespace SlideWorks.WebApi.Features.Polls;

// update_poll's arguments as the tool bound them: each is null when left out, which keeps the poll's current value. The
// three enums come as their wire names, as set_sharing's level does. Correct 0 clears the correct answer, since null
// means left out. Answer is a guess's real number, where 0 is a real number, so ClearAnswer is what removes it.
public sealed record PollSettingsChange(string? Pick, int? Max, string? Results, int? Correct, string? Opens, string? Answers = null,
    int? Answer = null, bool ClearAnswer = false);

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// What a run the command never reported says (C5), word for word. None of them holds the command.
public static class SyncMessages
{
    public const string NO_REPORT = "The sync command finished without reporting a result.";

    public const string NOT_STARTED = "The sync command couldn't be started.";

    public const string SERVER_STOPPED = "The server stopped during the sync.";

    public static string ExitCode(int code) => $"The sync command ended with exit code {code}.";

    public static string TimedOut(int minutes) => $"The sync command ran for more than {minutes} minutes and was stopped.";
}

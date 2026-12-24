namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// Runs a deployment's sync command.
public interface ISyncProcess
{
    // The command's exit code. environment is added to the server's own. Throws Win32Exception when the command can't be
    // started, and OperationCanceledException once kill is cancelled and the command and its children are dead.
    Task<int> RunAsync(string command, IReadOnlyDictionary<string, string> environment, CancellationToken kill);
}

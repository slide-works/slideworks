using System.Diagnostics;
using System.Text;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// The command under /bin/sh. It gets an empty stdin, its stdout is dropped and its stderr goes to the log a line at a
// time. Neither is ever held whole, however much it prints.
[RegisterSingleton(For = typeof(ISyncProcess))]
public sealed class ShellSyncProcess(TimeProvider clock, ILogger<ShellSyncProcess> logger) : ISyncProcess
{
    public const int LINE_MAX = 500;

    // How long the pipes are read after the command ends. Only something it left running can hold them open that long.
    private static readonly TimeSpan DRAIN_LIMIT = TimeSpan.FromSeconds(2);

    public async Task<int> RunAsync(string command, IReadOnlyDictionary<string, string> environment, CancellationToken kill)
    {
        var start = new ProcessStartInfo("/bin/sh")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add("-c");
        start.ArgumentList.Add(command);
        foreach (var (name, value) in environment)
        {
            start.Environment[name] = value;
        }

        using var process = new Process { StartInfo = start };
        process.Start();
        process.StandardInput.Close();
        using var drain = new CancellationTokenSource();
        var pipes = Task.WhenAll(
            process.StandardOutput.BaseStream.CopyToAsync(Stream.Null, drain.Token),
            LogLinesAsync(process.StandardError, drain.Token));
        try
        {
            await process.WaitForExitAsync(kill);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync(CancellationToken.None);
            throw;
        }
        finally
        {
            if (await Task.WhenAny(pipes, Task.Delay(DRAIN_LIMIT, clock, CancellationToken.None)) != pipes)
            {
                await drain.CancelAsync();
            }
            // A pipe that was given up on, or broke, changes nothing about how the command ended.
            await pipes.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
        return process.ExitCode;
    }

    private async Task LogLinesAsync(StreamReader errors, CancellationToken cancellationToken)
    {
        var buffer = new char[4096];
        var line = new StringBuilder(LINE_MAX);
        try
        {
            int read;
            while ((read = await errors.ReadAsync(buffer, cancellationToken)) > 0)
            {
                for (var i = 0; i < read; i++)
                {
                    if (buffer[i] == '\n')
                    {
                        Log(line);
                    }
                    else if (line.Length < LINE_MAX && buffer[i] != '\r')
                    {
                        line.Append(buffer[i]);
                    }
                }
            }
        }
        finally
        {
            Log(line);
        }
    }

    private void Log(StringBuilder line)
    {
        if (line.Length > 0)
        {
            logger.LogInformation("Sync command: {Line}", line.ToString());
            line.Clear();
        }
    }
}

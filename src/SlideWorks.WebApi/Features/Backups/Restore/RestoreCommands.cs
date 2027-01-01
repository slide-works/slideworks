using ShipLean.Backups;
using ShipLean.Backups.Cli;

namespace SlideWorks.WebApi.Features.Backups;

// decrypt-backup and restore-blobs, run from the app's own image. Program hands them the arguments before it builds
// anything, so a restore never starts the app, and neither does a setting the app would refuse.
public static class RestoreCommands
{
    // The settings the app would read, from the same content root it would have.
    public static Task<int> RunAsync(IReadOnlyList<string> args)
    {
        var root = Environment.GetEnvironmentVariable("ASPNETCORE_CONTENTROOT")
            ?? Environment.GetEnvironmentVariable("DOTNET_CONTENTROOT")
            ?? Directory.GetCurrentDirectory();
        var environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
            ?? Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT")
            ?? Environments.Production;
        var configuration = new ConfigurationBuilder()
            .SetBasePath(Path.GetFullPath(root))
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile($"appsettings.{environment}.json", optional: true)
            .AddEnvironmentVariables()
            .Build();
        return RunAsync(args, Console.In, Console.Out, Console.Error, configuration, Path.GetFullPath(root));
    }

    public static Task<int> RunAsync(
        IReadOnlyList<string> args, TextReader input, TextWriter output, TextWriter error, IConfiguration configuration,
        string contentRootPath) =>
        BackupCli.RunAsync(
            args, input, output, error, configuration,
            new BackupCliOptions(
                SlideWorksBackups.Options, settings => new BlobFileTarget(settings, contentRootPath),
                "SLIDEWORKS_DATA_PATH or SLIDEWORKS_BLOB_*", SlideWorksBackups.FilesMode));
}

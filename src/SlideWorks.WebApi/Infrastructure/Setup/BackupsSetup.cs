using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// The only place the ShipLean.Backups package is wired. What depends on configuration (which database, whether there is a
// key folder) is decided when a service is resolved, never here.
public static class BackupsSetup
{
    private const string KEY_FOLDER_NAME = "slide-works-keys";

    public static IServiceCollection AddSlideWorksBackups(this IServiceCollection services)
    {
        services.AddBackups(SlideWorksBackups.Options)
            .UseConfigReader<BackupConfigReader>()
            .UseInProcessRuns<BackupRunStore>()
            .AddFolder(KeyFolder);
        // Null unless the files belong in the archive: the package takes the source as an optional argument and then
        // copies none.
        services.AddSingleton<IBackupFileSource>(provider =>
            provider.GetRequiredService<IBackupFilesPlace>().Place == BackupFilesPlace.Archive
                ? ActivatorUtilities.CreateInstance<BackupFileSource>(provider)
                : null!);

        var postgres = new ServiceCollection();
        new BackupsBuilder(postgres, SlideWorksBackups.Options).UsePostgres(
            provider => provider.GetRequiredService<IConfiguration>()[StorageSettings.DB_CONNECTION]!);
        var sqlite = new ServiceCollection();
        new BackupsBuilder(sqlite, SlideWorksBackups.Options).UseSqlite(
            provider => StorageSettings.SqliteConnectionString(provider.GetRequiredService<IConfiguration>()));
        AddByDatabase<IBackupDatabase>(services, postgres, sqlite);
        AddByDatabase<IBackupLock>(services, postgres, sqlite);
        return services;
    }

    // The package registers a database copy and a lock for each engine. Both are kept aside, and the engine the settings
    // name gives the one this app resolves.
    private static void AddByDatabase<T>(IServiceCollection services, ServiceCollection postgres, ServiceCollection sqlite)
        where T : class
    {
        var onPostgres = postgres.Single(descriptor => descriptor.ServiceType == typeof(T));
        var onSqlite = sqlite.Single(descriptor => descriptor.ServiceType == typeof(T));
        services.AddSingleton(provider =>
        {
            var chosen = StorageSettings.UsesPostgres(provider.GetRequiredService<IConfiguration>()) ? onPostgres : onSqlite;
            return chosen.ImplementationFactory is { } factory
                ? (T)factory(provider)
                : (T)ActivatorUtilities.CreateInstance(provider, chosen.ImplementationType!);
        });
    }

    // The folder is backed up exactly when the app keeps its sign-in keys in it (AuthSetup).
    private static BackupFolder? KeyFolder(IServiceProvider provider)
    {
        var configuration = provider.GetRequiredService<IConfiguration>();
        return StorageSettings.UsesPostgres(configuration) || provider.GetRequiredService<IHostEnvironment>().IsDevelopment()
            ? null
            : new BackupFolder(KEY_FOLDER_NAME, AuthSetup.KeysDirectory(configuration));
    }
}

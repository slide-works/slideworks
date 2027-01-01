using Agoda.IoC.Core;
using ShipLean.Backups;
using ShipLean.Backups.Rules;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Backups;

// What an admin can do about backups: save the settings, try a destination, and start a run.
[RegisterPerRequest]
public class BackupSettingsCommands(
    IBackupSettings settings, BackupSettingsRules rules, IBackupDestinationFactory destinations, IBackupTrigger trigger,
    AdminBackupViews views, ICurrentActor actor, TimeProvider clock,
    ILogger<BackupSettingsCommands> logger)
{
    public const string CHOOSE_DESTINATION = "Choose where backups go: an S3 bucket or a folder.";

    public const string SEND_EVERYTHING = "Send enabled, cron and keep with every save.";

    public const string SET_PASSPHRASE = "Set a passphrase: every backup is encrypted with it.";

    public const string TYPE_SECRET_KEY_AGAIN = "Type the secret key again: the saved one can't be read.";

    public const string ENTER_SECRET_KEY = "Enter the secret key that goes with this access key ID.";

    public const string ALREADY_RUNNING = "A backup is already running.";

    public const string SAVE_FIRST = "Save the backup settings first.";

    public const string SHUTTING_DOWN = "SlideWorks is shutting down. Try again in a minute.";

    public const string TEST_FAILED = "The connection test failed unexpectedly. The server log names the kind of error.";

    public const string TEST_TIMED_OUT = "The destination didn't answer within 30 seconds. Check the address and try again.";

    private static readonly TimeSpan PROBE_TIME = TimeSpan.FromSeconds(30);

    public async Task<AdminBackupsView> SaveAsync(BackupSettingsInput? input, CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        var destination = Destination(input?.Destination, saved);
        if (input is not { Enabled: { } enabled, Cron: { } cron, Keep: { } keep })
        {
            throw new BadRequestException(SEND_EVERYTHING);
        }

        var schedule = Accepted(rules.Cron(cron));
        var keepCount = Accepted(BackupSettingsRules.KeepCount(keep));
        string? passphrase = null;
        if (input.Passphrase is not null)
        {
            passphrase = Accepted(BackupSettingsRules.Passphrase(input.Passphrase));
        }
        else if (saved is not { SecretsReadable: true })
        {
            throw new BadRequestException(SET_PASSPHRASE);
        }

        await settings.SaveAsync(enabled, destination, schedule, keepCount, passphrase, cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<BackupTestView> TestAsync(BackupDestinationInput? input, CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        var destination = Destination(input, saved);
        // A secret key left out is the saved one, which Destination has checked is there and readable.
        if (destination.S3 is { AccessKeyId: not null, SecretKey: null } s3)
        {
            destination = destination with { S3 = s3 with { SecretKey = saved!.Destination.S3!.SecretKey } };
        }

        // The package's S3 client waits for weeks. The wait ends at the deadline even when the probe, or disposing of the
        // destination, doesn't heed its token or blocks its thread, as a hung network share does.
        using var deadline = new CancellationTokenSource(PROBE_TIME, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(deadline.Token, cancellationToken);
        var token = linked.Token;
        var probing = Task.Run(() => ProbeAsync(destination, token), token);
        try
        {
            return await await Task.WhenAny(probing, UntilCancelledAsync(token));
        }
        catch (Exception) when (deadline.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            return new BackupTestView(false, TEST_TIMED_OUT);
        }
    }

    // Never answers: it only ends, as cancelled, with the token.
    private static async Task<BackupTestView> UntilCancelledAsync(CancellationToken cancellationToken)
    {
        await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
        throw new OperationCanceledException(cancellationToken);
    }

    private async Task<BackupTestView> ProbeAsync(BackupDestinationConfig destination, CancellationToken cancellationToken)
    {
        string failure;
        try
        {
            await using var target = destinations.Create(destination);
            var probe = await target.ProbeAsync(cancellationToken);
            return new BackupTestView(probe.Ok, probe.Message);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            failure = exception.GetType().Name;
        }

        // The type only, never the exception: the message of one nothing expects may hold a secret.
        logger.LogWarning("A backup connection test failed ({Error})", failure);
        return new BackupTestView(false, TEST_FAILED);
    }

    public async Task<AdminBackupsView> RunAsync(CancellationToken cancellationToken)
    {
        if (await settings.ReadAsync(cancellationToken) is not { SecretsReadable: true })
        {
            throw new ConflictException(SAVE_FIRST);
        }

        var started = await trigger.RequestAsync(
            BackupTriggerKind.Manual, actor.PresenterId!.Value.ToString(), scheduledFor: null, cancellationToken);
        return started.Refusal switch
        {
            null => await views.BuildAsync(cancellationToken),
            BackupRefusal.NotConfigured => throw new ConflictException(SAVE_FIRST),
            BackupRefusal.Busy => throw new ConflictException(ALREADY_RUNNING),
            BackupRefusal.Stopping => throw new ConflictException(SHUTTING_DOWN),
            var refusal => throw new InvalidOperationException($"A manual backup is never refused as {refusal}."),
        };
    }

    // The destination as the rules normalise it, with its keys checked against the saved ones. A null secret key stays
    // null: it keeps the saved one. Text left out counts as empty, and the rules word the refusal.
    private static BackupDestinationConfig Destination(BackupDestinationInput? input, SavedBackupSettings? saved)
    {
        var sent = input switch
        {
            { Provider: BackupDestinationConfig.S3Provider, S3: { } s3 } => new BackupDestinationConfig(
                BackupDestinationConfig.S3Provider,
                new S3DestinationConfig(
                    s3.Region ?? string.Empty, s3.EndpointUrl, s3.Bucket ?? string.Empty, s3.Prefix ?? string.Empty,
                    s3.ForcePathStyle ?? false, s3.AccessKeyId, s3.SecretKey)),
            { Provider: BackupDestinationConfig.FolderProvider, Folder: { } folder } => new BackupDestinationConfig(
                BackupDestinationConfig.FolderProvider, null, new FolderDestinationConfig(folder.Path ?? string.Empty)),
            _ => throw new BadRequestException(CHOOSE_DESTINATION),
        };
        var destination = Accepted(BackupSettingsRules.Destination(sent));
        if (destination.S3 is { AccessKeyId: not null, SecretKey: null })
        {
            if (saved is not { HasSecretKey: true })
            {
                throw new BadRequestException(ENTER_SECRET_KEY);
            }

            if (!saved.SecretsReadable)
            {
                throw new BadRequestException(TYPE_SECRET_KEY_AGAIN);
            }
        }

        return destination;
    }

    private static T Accepted<T>(BackupRuleResult<T> result) =>
        result.Error is { } error ? throw new BadRequestException(error.Message) : result.Value!;
}

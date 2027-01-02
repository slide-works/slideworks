using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Settings.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Settings;

// The server's simple settings, which an admin changes for everyone: the one place the ServerSettings table is read and
// written. Whoever calls it checks that the person is an admin.
[RegisterPerRequest]
public class ServerSettings(AppDbContext db, TimeProvider time, ICurrentActor actor)
{
    private const string PRIMARY_KEY = "PK_ServerSettings";

    // Null until an admin has chosen. A value this version doesn't know, which a newer one may have stored, is read as the
    // enum's first member, so put the safe choice first.
    public async Task<T?> FindAsync<T>(string key, CancellationToken cancellationToken = default)
        where T : struct, Enum
    {
        var stored = await db.ServerSettings.AsNoTracking().Where(row => row.Key == key).Select(row => row.Value).SingleOrDefaultAsync(cancellationToken);
        if (stored == null)
        {
            return null;
        }
        return Enum.GetNames<T>().Contains(stored, StringComparer.Ordinal) ? Enum.Parse<T>(stored) : default(T);
    }

    public Task SetAsync<T>(string key, T value, CancellationToken cancellationToken)
        where T : struct, Enum => SaveAsync(key, value.ToString(), cancellationToken);

    // Saves a first choice and leaves one that is already there alone.
    public async Task SetIfUnsetAsync<T>(string key, T value, CancellationToken cancellationToken)
        where T : struct, Enum
    {
        if (!await db.ServerSettings.AnyAsync(row => row.Key == key, cancellationToken))
        {
            await InsertAsync(key, value.ToString(), cancellationToken);
        }
    }

    private async Task SaveAsync(string key, string value, CancellationToken cancellationToken)
    {
        if (await ChangeAsync(key, value, cancellationToken) == 0 && !await InsertAsync(key, value, cancellationToken))
        {
            await ChangeAsync(key, value, cancellationToken);
        }
    }

    // False when another admin made the first choice in between.
    private async Task<bool> InsertAsync(string key, string value, CancellationToken cancellationToken)
    {
        var row = new ServerSettingRow { Key = key, Value = value, ChangedAt = time.GetUtcNow(), ChangedByUserId = actor.PresenterId };
        db.ServerSettings.Add(row);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, PRIMARY_KEY))
        {
            db.Entry(row).State = EntityState.Detached;
            return false;
        }
    }

    private Task<int> ChangeAsync(string key, string value, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var by = actor.PresenterId;
        return db.ServerSettings.Where(row => row.Key == key).ExecuteUpdateAsync(
            set => set.SetProperty(row => row.Value, value).SetProperty(row => row.ChangedAt, now).SetProperty(row => row.ChangedByUserId, by),
            cancellationToken);
    }
}

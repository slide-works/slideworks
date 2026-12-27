using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.People;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// The SLIDEWORKS_ADMIN_EMAIL bootstrap runs inside the upsert: after the person is saved, one conditional update makes them
// an approved admin if their email matches and no admin exists yet.
[RegisterPerRequest(For = typeof(IUserDirectory))]
public class EfUserDirectory(AppDbContext db, TimeProvider clock, IConfiguration configuration) : IUserDirectory
{
    private const string EMAIL_INDEX = "IX_Users_Email";
    private const string SUBJECT_INDEX = "IX_Users_GoogleSubject";

    // The stand-in Google subject of a person FindOrCreateApprovedAsync creates.
    private const string NO_GOOGLE_SUBJECT_PREFIX = "none:";

    // Two first sign-ins for one subject can race: both find nothing and both insert. The loser's insert breaks the
    // unique index, so it starts again, finds the winner's row and updates it. Two subjects with one new email can race
    // the same way past the caller's email check; then the loser's email belongs to the winner, and it gets
    // EmailLinkedException rather than a second unique-index failure.
    public async Task<User> UpsertAsync(string googleSubject, string email, string name, string? pictureUrl)
    {
        name = FreeText.WithoutNul(name);
        try
        {
            return await UpsertOnceAsync(googleSubject, email, name, pictureUrl);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, SUBJECT_INDEX) || db.IsUniqueViolation(error, EMAIL_INDEX))
        {
            db.ChangeTracker.Clear();
            var owner = await FindByEmailAsync(email);
            // The directory can make the account between this sign-in's lookup and its insert. Trying again links to it,
            // unless this subject is already another person's.
            var linkable = owner is { GoogleSubject: null, CreatedByDirectory: true }
                && !await db.Users.AnyAsync(u => u.GoogleSubject == googleSubject);
            if (owner != null && owner.GoogleSubject != googleSubject && !linkable)
            {
                throw new EmailLinkedException();
            }
            return await UpsertOnceAsync(googleSubject, email, name, pictureUrl);
        }
    }

    public Task<User?> FindByEmailAsync(string email)
    {
        var normalised = Normalise(email);
        return db.Users.SingleOrDefaultAsync(u => u.Email == normalised);
    }

    public async Task<ProxyAccount> AdoptByEmailAsync(string email, string? name)
    {
        name = FreeText.WithoutNul(name);
        try
        {
            return await AdoptOnceAsync(email, name);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, EMAIL_INDEX))
        {
            db.ChangeTracker.Clear();
            return await AdoptOnceAsync(email, name);
        }
    }

    private async Task<ProxyAccount> AdoptOnceAsync(string email, string? name)
    {
        var normalisedEmail = Normalise(email);
        var usable = DisplayName.UsableName(name);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == normalisedEmail);
        if (user != null)
        {
            if (user.Access == UserAccess.Rejected)
            {
                return new ProxyAccount(user, MaySignIn: false);
            }

            // With no usable name, a stored name that is still the raw email prefix (how people were named before
            // names were tidied) becomes the tidied one. Any other stored name stays.
            var signInName = usable
                ?? (user.Name == DisplayName.EmailPrefix(normalisedEmail) ? DisplayName.NameFromEmail(normalisedEmail) : null);
            if (signInName != null && !user.NameSetByPerson)
            {
                user.Name = signInName;
            }

            await db.SaveChangesAsync();
            if (IsAdminEmail(user.Email) && await BootstrapAdminAsync(user.Id))
            {
                await db.Entry(user).ReloadAsync();
            }

            return new ProxyAccount(user, user.Access == UserAccess.Approved);
        }

        user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalisedEmail,
            Name = usable ?? DisplayName.NameFromEmail(normalisedEmail),
            GoogleSubject = null,
            PictureUrl = null,
            Access = UserAccess.Approved,
            CreatedAt = clock.GetUtcNow(),
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        if (IsAdminEmail(user.Email) && await BootstrapAdminAsync(user.Id))
        {
            await db.Entry(user).ReloadAsync();
        }

        return new ProxyAccount(user, user.Access == UserAccess.Approved);
    }

    // Two pods starting together with the review account on both find nothing and both insert; the loser's insert breaks
    // IX_Users_Email, which means the account now exists, so it starts again and finds it.
    public async Task<User> FindOrCreateApprovedAsync(string email, string name)
    {
        name = FreeText.WithoutNul(name);
        try
        {
            return await FindOrCreateApprovedOnceAsync(email, name);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, EMAIL_INDEX))
        {
            db.ChangeTracker.Clear();
            return await FindOrCreateApprovedOnceAsync(email, name);
        }
    }

    private async Task<User> FindOrCreateApprovedOnceAsync(string email, string name)
    {
        var user = await FindByEmailAsync(email);
        var now = clock.GetUtcNow();
        if (user == null)
        {
            var id = Guid.NewGuid();
            user = new User
            {
                Id = id,
                // A Google subject is digits, so this stand-in can't be anyone's. The unique index then refuses a Google sign-in with this email.
                GoogleSubject = NO_GOOGLE_SUBJECT_PREFIX + id.ToString("N"),
                Email = Normalise(email),
                Name = name,
                CreatedAt = now,
                Access = UserAccess.Approved,
                AccessChangedAt = now,
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            return user;
        }
        if (user.Access == UserAccess.Pending)
        {
            await db.Users
                .Where(u => u.Id == user.Id && u.Access == UserAccess.Pending)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(u => u.Access, UserAccess.Approved)
                    .SetProperty(u => u.AccessChangedAt, now)
                    .SetProperty(u => u.AccessChangedBy, (Guid?)null));
            await db.Entry(user).ReloadAsync();
        }
        return user;
    }

    private async Task<User> UpsertOnceAsync(string googleSubject, string email, string name, string? pictureUrl)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.GoogleSubject == googleSubject)
            ?? await LinkDirectoryAccountAsync(googleSubject, Normalise(email));
        if (user == null)
        {
            user = new User
            {
                Id = Guid.NewGuid(),
                GoogleSubject = googleSubject,
                Email = Normalise(email),
                Name = name,
                CreatedAt = clock.GetUtcNow(),
            };
            db.Users.Add(user);
        }
        user.Email = Normalise(email);
        if (!user.NameSetByPerson)
        {
            user.Name = name;
        }
        user.PictureUrl = pictureUrl;
        await db.SaveChangesAsync();
        if (IsAdminEmail(user.Email) && await BootstrapAdminAsync(user.Id))
        {
            await db.Entry(user).ReloadAsync();
        }
        return user;
    }

    // The one way a sign-in takes over an account it didn't make (C4): the directory made it and it has no Google subject
    // yet. One conditional update, so of two subjects arriving at once only one gets it; the other then finds the email
    // taken. The caller has checked that Google verified the email. Null when there is no such account.
    private async Task<User?> LinkDirectoryAccountAsync(string googleSubject, string normalisedEmail)
    {
        var linked = await db.Users
            .Where(u => u.Email == normalisedEmail && u.GoogleSubject == null && u.CreatedByDirectory)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.GoogleSubject, googleSubject));
        if (linked == 0)
        {
            return null;
        }
        var user = await db.Users.SingleAsync(u => u.GoogleSubject == googleSubject);
        // The sign-in may have read this person before the update, and the context still holds that copy.
        await db.Entry(user).ReloadAsync();
        return user;
    }

    private bool IsAdminEmail(string normalisedEmail)
    {
        var adminEmail = configuration[IUserDirectory.ADMIN_EMAIL_SETTING]?.Trim();
        return !string.IsNullOrEmpty(adminEmail) && string.Equals(Normalise(adminEmail), normalisedEmail, StringComparison.Ordinal);
    }

    // One conditional update, so "no admin exists" holds at the moment the admin is made.
    private async Task<bool> BootstrapAdminAsync(Guid userId)
    {
        var now = clock.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync();
        // Invariant: the first-admin bootstrap only fires while no admin exists, and never beside an admin change
        // (the same lock EfUserAccounts takes), so two sign-ins cannot both become the first admin.
        await db.LockAsync(EfUserAccounts.ADMINS_LOCK);
        var changed = await db.Users
            .Where(u => u.Id == userId && !db.Users.Any(other => other.IsAdmin))
            .ExecuteUpdateAsync(set => set
                .SetProperty(u => u.Access, UserAccess.Approved)
                .SetProperty(u => u.IsAdmin, true)
                .SetProperty(u => u.InactiveByDirectory, false)
                .SetProperty(u => u.AccessChangedAt, now)
                .SetProperty(u => u.AccessChangedBy, (Guid?)null));
        await transaction.CommitAsync();
        return changed == 1;
    }

    private static string Normalise(string email) => email.Trim().ToLowerInvariant();
}

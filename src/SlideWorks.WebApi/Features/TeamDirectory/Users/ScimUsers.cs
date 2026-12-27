using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.People;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.OAuth.Stores;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// The people the team directory sees and changes (C4). Access changes go through IUserAccounts, which holds the rules
// about the last admin and about people an admin turned down. A request is checked whole before anything is written.
[RegisterPerRequest(Concrete = true)]
public sealed class ScimUsers(AppDbContext db, IUserAccounts accounts, IAgentTokens agentTokens, TimeProvider clock)
{
    private const string EMAIL_INDEX = "IX_Users_Email";
    private const string LAST_ADMIN = "This is the only admin.";
    private const string TAKEN = "A person with this userName already exists.";

    public static ScimException NotFound() => new(StatusCodes.Status404NotFound, "No person has that id.");

    public async Task<ScimList<ScimUser>> ListAsync(ScimFilter? filter, ScimPaging paging, string baseUrl, CancellationToken cancellationToken)
    {
        var users = db.Users.AsNoTracking();
        if (filter != null)
        {
            var email = ViewerEmails.Normalize(filter.Value);
            users = users.Where(u => u.Email == email);
        }
        var total = await users.CountAsync(cancellationToken);
        var page = await users.OrderBy(u => u.Id).Skip(paging.Skip).Take(paging.Count).ToListAsync(cancellationToken);
        return ScimList<ScimUser>.From(paging, total, page.ConvertAll(user => ScimUser.From(user, baseUrl)));
    }

    public async Task<ScimUser> GetAsync(Guid id, string baseUrl) => ScimUser.From(await FindAsync(id), baseUrl);

    // Approved and with no Google subject, so their first Google sign-in links to it. One sent as inactive starts turned
    // off by the directory.
    public async Task<ScimUser> CreateAsync(ScimUserBody body, string baseUrl)
    {
        var email = Email(body.UserName);
        CheckEmails(body.Emails, email);
        var active = ScimActive.From(body.Active) ?? true;
        var now = clock.GetUtcNow();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            Name = Name(body.DisplayName) ?? DisplayName.NameFromEmail(email),
            CreatedAt = now,
            Access = active ? UserAccess.Approved : UserAccess.Rejected,
            AccessChangedAt = now,
            CreatedByDirectory = true,
            InactiveByDirectory = !active,
        };
        if (await db.Users.AnyAsync(u => u.Email == email))
        {
            throw Taken();
        }
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync();
        }
        // A first sign-in, or another POST, took the email since the check.
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, EMAIL_INDEX))
        {
            throw Taken();
        }
        return ScimUser.From(user, baseUrl);
    }

    public async Task<ScimUser> ReplaceAsync(Guid id, ScimUserBody body, string baseUrl)
    {
        var user = await FindAsync(id);
        if (body.UserName != null)
        {
            CheckUnchanged(body.UserName, user.Email);
        }
        CheckEmails(body.Emails, user.Email);
        return await ApplyAsync(user, new ScimUserChange(Name(body.DisplayName), ScimActive.From(body.Active)), baseUrl);
    }

    public async Task<ScimUser> PatchAsync(Guid id, ScimPatchBody body, string baseUrl)
    {
        var user = await FindAsync(id);
        return await ApplyAsync(user, ScimUserChange.From(body, user.Email), baseUrl);
    }

    public static void CheckUnchanged(string? userName, string email)
    {
        if (userName == null || ViewerEmails.Normalize(userName) != email)
        {
            throw new ScimException(StatusCodes.Status400BadRequest, "userName can't be changed.", "mutability");
        }
    }

    // Null when the directory sent no name to use, which leaves a stored name as it is.
    public static string? Name(string? displayName) => DisplayName.UsableName(FreeText.WithoutNul(displayName));

    private static ScimException Taken() => new(StatusCodes.Status409Conflict, TAKEN, "uniqueness");

    private static string Email(string? userName)
    {
        var email = userName?.Trim() ?? "";
        // A NUL passes the address rule, and Postgres can't hold one.
        return ViewerEmails.IsEmail(email) && !email.Contains('\0', StringComparison.Ordinal)
            ? ViewerEmails.Normalize(email)
            : throw new ScimException(StatusCodes.Status400BadRequest, "userName must be a full email address.", "invalidValue");
    }

    // userName and emails[0].value are one thing here.
    private static void CheckEmails(IReadOnlyList<ScimUserEmail?>? emails, string email)
    {
        if (emails is [var first, ..] && (first?.Value == null || ViewerEmails.Normalize(first.Value) != email))
        {
            throw new ScimException(StatusCodes.Status400BadRequest, "emails[0].value must be the same as userName.", "invalidValue");
        }
    }

    private async Task<User> FindAsync(Guid id)
        => await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id) ?? throw NotFound();

    // Access first: it is the only change that can be refused, and a refusal writes nothing.
    private async Task<ScimUser> ApplyAsync(User user, ScimUserChange change, string baseUrl)
    {
        if (change.Active is true)
        {
            // NotAllowed leaves the person as they are: already on, or turned down by an admin. The answer says which.
            await accounts.TurnOnByDirectoryAsync(user.Id);
        }
        else if (change.Active is false)
        {
            await TurnOffAsync(user);
        }
        if (change.DisplayName is { } name)
        {
            await db.Users
                .Where(u => u.Id == user.Id && !u.NameSetByPerson)
                .ExecuteUpdateAsync(set => set.SetProperty(u => u.Name, name));
        }
        return await GetAsync(user.Id, baseUrl);
    }

    // As an admin's revoke does (AdminUserCommands): a refusal has no side effects, and agent tokens are ended before the
    // change, so a failure between the two can't leave tokens that approval would revive, and again after it, for a code
    // redeemed in between.
    private async Task TurnOffAsync(User user)
    {
        if (user.IsAdmin && !await db.Users.AnyAsync(u => u.IsAdmin && u.Id != user.Id))
        {
            throw new ScimException(StatusCodes.Status409Conflict, LAST_ADMIN);
        }
        await agentTokens.RevokeAllForPresenterAsync(user.Id);
        // The check above can be stale; this one holds under the admins lock.
        if (await accounts.TurnOffByDirectoryAsync(user.Id) == AccountChange.LastAdmin)
        {
            throw new ScimException(StatusCodes.Status409Conflict, LAST_ADMIN);
        }
        await agentTokens.RevokeAllForPresenterAsync(user.Id);
    }
}

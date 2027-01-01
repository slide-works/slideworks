using System.Security.Claims;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// What an agent may do with a deck's files (SW-569 C4): all of it, on a deck its person can edit. Anyone else, a reader
// included, is told the deck or the file isn't there. Each check reads access fresh. Per request.
[RegisterPerRequest]
public sealed class DeckFileAgentAccess(AppDbContext db, IDeckAccess access)
{
    public async Task RequireDeckAsync(string deckId, ICurrentActor actor)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    // The live file with this id, on a deck the actor can edit.
    public async Task<DeckFile> RequireFileAsync(string fileId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        var file = await db.DeckFiles.AsNoTracking().SingleOrDefaultAsync(f => f.Id == fileId && f.RemovedAt == null, cancellationToken);
        return file is not null && await access.CanEditAsync(file.DeckId, actor) ? file : throw DeckFileRefusals.FileNotFound();
    }

    // A request to a one-time address has nobody signed in. This checks the person the address was made for, while they
    // are approved and can edit the deck; anything else is an address that has gone.
    public async Task RequireAddressHolderAsync(Guid userId, string deckId, CancellationToken cancellationToken)
    {
        var email = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.Access == UserAccess.Approved)
            .Select(u => u.Email)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw DeckFileRefusals.AddressGone();
        // Only for the access rules, which read a share by email.
        var person = new PrincipalActor(new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(SlideWorksClaims.PRESENTER_ID, userId.ToString()), new Claim(SlideWorksClaims.EMAIL, email)])));
        if (!await access.CanEditAsync(deckId, person))
        {
            throw DeckFileRefusals.AddressGone();
        }
    }
}

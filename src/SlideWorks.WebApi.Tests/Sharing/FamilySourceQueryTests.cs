using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// The narrow queries of IDeckSources must answer as the wider ones they replaced, over every level of a deck and its
// parent, a parent of the same owner and of another, and either of them in Trash. The rows are written straight to the
// database, so that states no route makes (a live deck inside a parent in Trash) are covered too.
[TestFixture]
[CancelAfter(60000)]
public class FamilySourceQueryTests : ApiTestFixture
{
    public enum Trash
    {
        Neither,
        Deck,
        Parent,
    }

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    // A null parent level is a deck inside nothing.
    private static IEnumerable<TestCaseData> Families()
    {
        foreach (var deck in Enum.GetValues<DeckSharing>())
        {
            yield return new TestCaseData(deck, null, false, Trash.Neither);
            yield return new TestCaseData(deck, null, false, Trash.Deck);
            foreach (var parent in Enum.GetValues<DeckSharing>())
            {
                foreach (var foreign in new[] { false, true })
                {
                    foreach (var trash in Enum.GetValues<Trash>())
                    {
                        yield return new TestCaseData(deck, (DeckSharing?)parent, foreign, trash);
                    }
                }
            }
        }
    }

    [TestCaseSource(nameof(Families))]
    public async Task Of_ShouldAnswerTheDeckAndItsLiveParent(DeckSharing level, DeckSharing? parentLevel, bool foreign, Trash trash)
    {
        var family = await SeedAsync(level, parentLevel, foreign, trash);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var deckId = family.Deck;

        var now = await scope.ServiceProvider.GetRequiredService<IDeckSources>().Of(deckId).Select(d => d.Id).ToListAsync();
        var before = await db.Decks
            .Where(source => source.Id == deckId || db.Decks.Any(d => d.Id == deckId && d.ParentId == source.Id))
            .Select(d => d.Id)
            .ToListAsync();

        now.ShouldBe(before, ignoreOrder: true);
        var withLiveParent = parentLevel is not null && trash != Trash.Parent ? 2 : 1;
        now.Count.ShouldBe(trash == Trash.Deck ? 0 : withLiveParent);
    }

    [TestCaseSource(nameof(Families))]
    public async Task IsOpenByLink_ShouldAnswerAsTheReachsLevelDoes(DeckSharing level, DeckSharing? parentLevel, bool foreign, Trash trash)
    {
        var family = await SeedAsync(level, parentLevel, foreign, trash);
        await using var scope = Factory.Services.CreateAsyncScope();
        var sources = scope.ServiceProvider.GetRequiredService<IDeckSources>();

        var now = await sources.IsOpenByLinkAsync(family.Deck);
        var before = (await sources.ReachAsync([family.Deck])).TryGetValue(family.Deck, out var reach) && reach.Level == DeckSharing.Link;

        now.ShouldBe(before);
    }

    [TestCaseSource(nameof(Families))]
    public async Task AnyOpenTo_ShouldAnswerAsTheReachDoesForEveryone(DeckSharing level, DeckSharing? parentLevel, bool foreign, Trash trash)
    {
        var family = await SeedAsync(level, parentLevel, foreign, trash);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sources = scope.ServiceProvider.GetRequiredService<IDeckSources>();
        var membership = scope.ServiceProvider.GetRequiredService<IGroupMembership>();
        var among = db.Decks.Where(d => d.Id == family.Deck);
        // Its own owner is let in by the caller, and the reach leaves them off the lists, so they aren't compared.
        var people = family.People.Where(email => email != TestUser.Sam.Email).ToList();
        var now = new Dictionary<string, bool>();
        var before = new Dictionary<string, bool>();

        // Each as stored, in another case, with spaces around it, and an empty one.
        var spellings = people
            .Concat(people.OfType<string>().SelectMany(email => new[] { email.ToUpperInvariant(), $"  {email} " }))
            .Append("")
            .ToList();

        foreach (var spelled in spellings)
        {
            now[spelled ?? "nobody"] = await sources.AnyOpenToAsync(among, spelled);
            // The reach's lists hold emails as ViewerEmails keeps them, so the old answer is asked with that.
            var email = string.IsNullOrWhiteSpace(spelled) ? null : ViewerEmails.Normalize(spelled);
            var teams = await membership.GroupIdsOf(email).ToListAsync();
            var reaches = await sources.ReachAsync([family.Deck]);
            before[spelled ?? "nobody"] = reaches.Values.Any(reach => reach.Level == DeckSharing.Link
                || (reach.Level == DeckSharing.Named
                    && ((email != null && reach.People.ContainsKey(email)) || teams.Exists(reach.Teams.ContainsKey))));
        }

        people.Count.ShouldBeGreaterThan(2);
        now.ShouldBe(before, ignoreOrder: true);
    }

    // ParentId has no foreign key, so a row can point at a deck that isn't there.
    [TestCase(DeckSharing.Private)]
    [TestCase(DeckSharing.Named)]
    [TestCase(DeckSharing.Link)]
    public async Task Queries_WhenTheParentIdPointsAtNothing_ShouldAnswerAsForNoParent(DeckSharing level)
    {
        var (deck, person, _) = await ListedDeckAsync(TestUser.Sam, level);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sources = scope.ServiceProvider.GetRequiredService<IDeckSources>();
        (await db.Decks.Where(d => d.Id == deck).ExecuteUpdateAsync(set => set.SetProperty(d => d.ParentId, "nosuchdeck00"))).ShouldBe(1);
        var among = db.Decks.Where(d => d.Id == deck);

        var of = await sources.Of(deck).Select(d => d.Id).ToListAsync();
        var byLink = await sources.IsOpenByLinkAsync(deck);
        var toThePerson = await sources.AnyOpenToAsync(among, person);
        var toAStranger = await sources.AnyOpenToAsync(among, TestUser.NewApproved().Email);

        of.ShouldBe([deck]);
        byLink.ShouldBe(level == DeckSharing.Link);
        toThePerson.ShouldBe(level != DeckSharing.Private);
        toAStranger.ShouldBe(level == DeckSharing.Link);
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    public async Task IsInLibrary_WhenTheEmailIsBlank_ShouldCountOnlyTheOwner(string? email)
    {
        var (deck, _, _) = await ListedDeckAsync(TestUser.Sam, DeckSharing.Named);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sources = scope.ServiceProvider.GetRequiredService<IDeckSources>();
        var owner = await db.Decks.Where(d => d.Id == deck).Select(d => d.OwnerId).SingleAsync();

        var owners = await sources.IsInLibraryAsync(deck, owner, email);
        var anyoneElses = await sources.IsInLibraryAsync(deck, Guid.NewGuid(), email);

        owners.ShouldBeTrue();
        anyoneElses.ShouldBeFalse();
    }

    // A deck of Sam's, inside a parent of Sam's or of another person's when a parent level is given. Each of the two lists
    // one person and one team of its own.
    private async Task<Family> SeedAsync(DeckSharing level, DeckSharing? parentLevel, bool foreign, Trash trash)
    {
        var parentOwner = foreign ? TestUser.NewApproved() : TestUser.Sam;
        var (deck, onDeck, deckTeamMember) = await ListedDeckAsync(TestUser.Sam, level);
        string? parent = null, onParent = null, parentTeamMember = null;
        if (parentLevel is { } openness)
        {
            (parent, onParent, parentTeamMember) = await ListedDeckAsync(parentOwner, openness);
            await FamilySeed.PutInsideAsync(Factory, deck, parent);
        }
        if (trash != Trash.Neither)
        {
            await TrashAsync(trash == Trash.Deck ? deck : parent!);
        }
        string?[] people = [onDeck, deckTeamMember, onParent, parentTeamMember, parentOwner.Email, TestUser.Sam.Email, TestUser.NewApproved().Email, null];
        return new Family(deck, people.Distinct().ToList());
    }

    private async Task<(string Deck, string Person, string TeamMember)> ListedDeckAsync(TestUser owner, DeckSharing level)
    {
        using var client = ClientFor(owner);
        var deck = await SharingApi.CreateDeckAsync(client);
        var person = TestUser.NewApproved().Email;
        var member = TestUser.NewApproved().Email;
        await TeamSeed.DeckGrantAsync(Factory, deck, await TeamSeed.GroupAsync(Factory, $"Team {Guid.NewGuid():N}", member));
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.DeckViewers.Add(new DeckViewer { DeckId = deck, Email = ViewerEmails.Normalize(person) });
        await db.SaveChangesAsync();
        (await db.Decks.Where(d => d.Id == deck).ExecuteUpdateAsync(set => set.SetProperty(d => d.Sharing, level))).ShouldBe(1);
        return (deck, person, member);
    }

    private async Task TrashAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var moved = await db.Decks.Where(d => d.Id == deck)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.DeletedAt, DateTimeOffset.UnixEpoch));
        moved.ShouldBe(1);
    }

    private sealed record Family(string Deck, IReadOnlyList<string?> People);
}

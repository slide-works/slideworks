using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

[TestFixture]
public class PlaybookRowSeedTests : ApiTestFixture
{
    [Test]
    public async Task Seed_WhenAPlaybookIsWritten_ShouldReadBack()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(
            Factory, TestUser.Sam, "sprint-review", template: "tpl_abc", access: DeckSharing.Named,
            inputs: [new PlaybookSeedInput("sprint", "The sprint number", true, "10")]);
        await PlaybookRowSeed.ViewerAsync(Factory, id, " Alex@Team.Example ");

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var playbook = await db.Playbooks.AsNoTracking().SingleAsync(p => p.Id == id);
        var owner = await db.Users.AsNoTracking().SingleAsync(u => u.Id == playbook.OwnerId);
        var viewer = await db.PlaybookViewers.AsNoTracking().SingleAsync(v => v.PlaybookId == id);

        id.ShouldMatch("^pbk_[0-9A-Za-z]{12}$");
        owner.Email.ShouldBe(TestUser.Sam.Email);
        playbook.ShortName.ShouldBe("sprint-review");
        playbook.TemplateRef.ShouldBe("tpl_abc");
        playbook.Access.ShouldBe(DeckSharing.Named);
        playbook.Revision.ShouldBe(1);
        playbook.CreatedAt.ShouldBe(Clock.GetUtcNow());
        playbook.UpdatedAt.ShouldBe(Clock.GetUtcNow());
        playbook.UpdatedByName.ShouldBe(TestUser.Sam.Name);
        playbook.UpdatedVia.ShouldBe(ActorVia.Web);
        playbook.DeletedAt.ShouldBeNull();
        playbook.InputsJson.ShouldBe("""[{"name":"sprint","description":"The sprint number","required":true,"example":"10"}]""");
        viewer.Email.ShouldBe("alex@team.example");
    }

    [Test]
    public async Task Seed_WhenAccessIsSetAndTheRowDeleted_ShouldReadBack()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "to-delete");
        await PlaybookRowSeed.AccessAsync(Factory, id, DeckSharing.Link);
        await PlaybookRowSeed.DeletedAsync(Factory, id);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var playbook = await db.Playbooks.AsNoTracking().SingleAsync(p => p.Id == id);

        playbook.Access.ShouldBe(DeckSharing.Link);
        playbook.DeletedAt.ShouldBe(Clock.GetUtcNow());
        playbook.InputsJson.ShouldBe("[]");
    }
}

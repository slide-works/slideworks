using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns each template; Alex is the person who may or may not use it. The rule equals what ListForAsync accepts.
[TestFixture]
public class PlaybookTemplateUsabilityTests : ApiTestFixture
{
    [Test]
    public async Task ForActor_WhenBuiltIn_ShouldBeUsable()
    {
        var result = await ForAsync(TestUser.Alex, "workshop");

        result.ShouldNotBeNull();
        result.Usable.ShouldBeTrue();
        result.Reason.ShouldBeNull();
        result.Ref.ShouldBe("workshop");
    }

    [Test]
    public async Task ForActor_WhenNoTemplateRef_ShouldBeNull()
    {
        (await ForAsync(TestUser.Alex, null)).ShouldBeNull();
        (await ForAsync(TestUser.Alex, "")).ShouldBeNull();
    }

    [Test]
    public async Task ForActor_WhenOwn_ShouldBeUsableEvenPrivate()
    {
        var id = await PublishedAsync(DeckSharing.Private);

        (await ForAsync(TestUser.Sam, id))!.Usable.ShouldBeTrue();
    }

    [Test]
    public async Task ForActor_WhenNamedListed_ShouldBeUsable()
    {
        var id = await PublishedAsync(DeckSharing.Named);
        await TemplateRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);

        (await ForAsync(TestUser.Alex, id))!.Usable.ShouldBeTrue();
        (await ForAsync(TestUser.Mira, id))!.Reason.ShouldBe("notShared");
    }

    [Test]
    public async Task ForActor_WhenLinkWithoutRow_ShouldBeNotShared()
    {
        var id = await PublishedAsync(DeckSharing.Link);

        var result = await ForAsync(TestUser.Alex, id);

        result!.Usable.ShouldBeFalse();
        result.Reason.ShouldBe("notShared");
    }

    [Test]
    public async Task ForActor_WhenPrivateWithViewerRow_ShouldBeNotShared()
    {
        var id = await PublishedAsync(DeckSharing.Private);
        await TemplateRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);

        (await ForAsync(TestUser.Alex, id))!.Reason.ShouldBe("notShared");
    }

    [Test]
    public async Task ForActor_WhenArchived_ShouldBeArchivedEvenForTheOwner()
    {
        var id = await PublishedAsync(DeckSharing.Named);
        await TemplateRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        (await Client.PostAsync($"/api/templates/{id}/archive", null)).EnsureSuccessStatusCode();

        (await ForAsync(TestUser.Alex, id))!.Reason.ShouldBe("archived");
        (await ForAsync(TestUser.Sam, id))!.Reason.ShouldBe("archived");
    }

    [Test]
    public async Task ForActor_WhenMissing_ShouldBeMissing()
    {
        var result = await ForAsync(TestUser.Alex, "tpl_doesnotexist");

        result!.Usable.ShouldBeFalse();
        result.Reason.ShouldBe("missing");
        result.Name.ShouldBe("tpl_doesnotexist");
    }

    [Test]
    public async Task ForActor_WhenDraftOnly_ShouldBeMissingEvenForTheOwner()
    {
        var id = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, await ManifestAsync());

        (await ForAsync(TestUser.Sam, id))!.Reason.ShouldBe("missing");
    }

    [Test]
    public async Task CanUse_WhenLinkTemplateListsEmail_ShouldBeTrue()
    {
        var id = await PublishedAsync(DeckSharing.Link);
        await TemplateRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var usability = scope.ServiceProvider.GetRequiredService<IPlaybookTemplateUsability>();

        (await usability.CanUseAsync(TestUser.Alex.Email.ToUpperInvariant(), alex.PresenterId, id, CancellationToken.None)).ShouldBeTrue();
        (await usability.CanUseAsync(TestUser.Mira.Email, null, id, CancellationToken.None)).ShouldBeFalse();
    }

    private async Task<string> PublishedAsync(DeckSharing access)
        => await TemplateRowSeed.PublishedAsync(Factory, TestUser.Sam, await ManifestAsync(), access: access);

    private static Task<string> ManifestAsync()
        => File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json"));

    private async Task<PlaybookTestActor> ActorAsync(TestUser person)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        return new PlaybookTestActor(user.Id, user.Email);
    }

    private async Task<TemplateUsability?> ForAsync(TestUser person, string? templateRef)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlaybookTemplateUsability>().ForActorAsync(actor, templateRef, CancellationToken.None);
    }
}

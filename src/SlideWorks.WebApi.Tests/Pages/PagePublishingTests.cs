using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

[TestFixture]
public class PagePublishingTests : ApiTestFixture
{
    [Test]
    public async Task MakePublic_WhenOwnersPrivatePages_ShouldStampVisibilityChangedAt()
    {
        var one = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "pub-one");
        var two = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "pub-two");
        var already = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "pub-already", visibility: Visibility.Public);
        Clock.Advance(TimeSpan.FromHours(1));

        var made = await MakePublicAsync(TestUser.Sam, one, two, already);

        made.Select(p => p.Id).ShouldBe([one, two], ignoreOrder: true);
        foreach (var id in new[] { one, two })
        {
            var page = await ReadAsync(id);
            page.Visibility.ShouldBe(Visibility.Public);
            page.VisibilityChangedAt.ShouldBe(Clock.GetUtcNow());
            page.Revision.ShouldBe(1);
        }
        (await ReadAsync(already)).VisibilityChangedAt.ShouldBeNull();
    }

    [Test]
    public async Task MakePublic_WhenSomeoneElsesPage_ShouldLeaveItAlone()
    {
        var theirs = await PageRowSeed.PageAsync(Factory, TestUser.Mira, "pub-theirs");
        var gone = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "pub-gone");
        await PageRowSeed.DeletedAsync(Factory, gone);

        var made = await MakePublicAsync(TestUser.Sam, theirs, gone);

        made.ShouldBeEmpty();
        (await ReadAsync(theirs)).Visibility.ShouldBe(Visibility.Private);
        (await ReadAsync(gone)).Visibility.ShouldBe(Visibility.Private);
    }

    [Test]
    public async Task MakePublic_WhenAPageIsNamed_ShouldPublishIt()
    {
        var mine = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "pub-named", visibility: Visibility.Named);
        var theirs = await PageRowSeed.PageAsync(Factory, TestUser.Mira, "pub-their-named", visibility: Visibility.Named);
        Clock.Advance(TimeSpan.FromHours(1));

        var made = await MakePublicAsync(TestUser.Sam, mine, theirs);

        made.Select(p => p.Id).ShouldBe([mine]);
        var page = await ReadAsync(mine);
        page.Visibility.ShouldBe(Visibility.Public);
        page.VisibilityChangedAt.ShouldBe(Clock.GetUtcNow());
        var other = await ReadAsync(theirs);
        other.Visibility.ShouldBe(Visibility.Named);
        other.VisibilityChangedAt.ShouldBeNull();
    }

    private async Task<IReadOnlyList<Features.Pages.Data.PageRecord>> MakePublicAsync(TestUser owner, params string[] ids)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, owner);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await PagePublishing.MakePublicAsync(db, user.Id, ids, Clock.GetUtcNow());
    }

    private async Task<Features.Pages.Data.PageRecord> ReadAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.AsNoTracking().SingleAsync(p => p.Id == id);
    }
}

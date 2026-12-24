using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mail;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing.Email;

// The share email for playbooks and pages. No route shares one yet, so a notice goes to IShareNotifier as their sharing
// will send it. The queue is in order, so once a barrier address is mailed, everything queued before it has been handled.
[TestFixture]
public class ShareEmailKindsTests : ApiTestFixture
{
    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(20);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeMailSender.AddTo(services);
        services.AddSingleton<IMailSender>(provider => new SignallingMailSender(provider.GetRequiredService<FakeMailSender>()));
    };

    [TestCase(ShareKind.Playbook, "playbook", "/playbooks/")]
    [TestCase(ShareKind.Page, "page", "/playbooks/pages/")]
    public async Task Send_WhenAPlaybookOrPageIsShared_ShouldNameItAndLinkToIt(ShareKind kind, string noun, string path)
    {
        var recipient = NewAddress();
        var item = await CreateAsync(kind, "Q3 roadmap");

        await ShareAsync(kind, item, recipient);
        var mail = await MailAsync(recipient);

        var url = BaseUrl() + path + item;
        mail.Subject.ShouldBe($"Sam Rivera shared a {noun} with you");
        mail.Text.ShouldBe($"Sam Rivera (sam@team.example) shared a {noun} with you.\n\nQ3 roadmap\n{url}\n\nDon't want these emails? Unsubscribe: {mail.UnsubscribeUrl}\n");
        mail.Html.ShouldContain($"<a href=\"{WebUtility.HtmlEncode(url)}\">Q3 roadmap</a>");
        // The mail is recorded before its row is saved; the barrier's mail comes after both.
        await BarrierAsync();
        await using var scope = Factory.Services.CreateAsyncScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().ShareEmails.AsNoTracking().SingleAsync(r => r.RecipientEmail == recipient);
        (row.Kind, row.ItemId).ShouldBe((kind, item));
    }

    [TestCase(ShareKind.Playbook)]
    [TestCase(ShareKind.Page)]
    public async Task Send_WhenTheItemIsDeletedWhileItsEmailWaits_ShouldSendNothing(ShareKind kind)
    {
        var recipient = NewAddress();
        var item = await CreateAsync(kind, "Q3 roadmap");
        using var deleted = await Client.DeleteAsync($"/api/{(kind == ShareKind.Page ? "pages" : "playbooks")}/{item}");
        deleted.IsSuccessStatusCode.ShouldBeTrue(await deleted.Content.ReadAsStringAsync());

        await ShareAsync(kind, item, recipient);
        await BarrierAsync();

        Mail.SentTo(recipient).ShouldBeEmpty();
    }

    [Test]
    public async Task Send_WhenThreeKindsReachedTheDailyLimit_ShouldNotSendAFourth()
    {
        var recipient = NewAddress();
        var deck = await SharingApi.CreateDeckAsync(Client);
        var playbook = await CreateAsync(ShareKind.Playbook, "Q3 roadmap");
        var page = await CreateAsync(ShareKind.Page, "Q3 roadmap");
        await SharingApi.PutOkAsync(Client, deck, "named", recipient);
        await ShareAsync(ShareKind.Playbook, playbook, recipient);
        await ShareAsync(ShareKind.Page, page, recipient);

        await ShareAsync(ShareKind.Page, page, recipient);
        await BarrierAsync();

        Mail.SentTo(recipient).Select(m => m.Subject.Split(' ')[^3]).ShouldBe(["deck", "playbook", "page"]);
    }

    [Test]
    public async Task Send_WhenAPlaybookNameHasLineBreaksOrBidi_ShouldStripThemFromSubjectAndBody()
    {
        var recipient = NewAddress();
        var bidi = char.ConvertFromUtf32(0x202E);
        var playbook = await CreateAsync(ShareKind.Playbook, "Q\r\nBcc: x@y.example" + bidi + "4");

        await ShareAsync(ShareKind.Playbook, playbook, recipient);
        var mail = await MailAsync(recipient);

        mail.Subject.ShouldBe("Sam Rivera shared a playbook with you");
        mail.Text.ShouldContain("\nQBcc: x@y.example4\n");
        mail.Html.ShouldContain(">QBcc: x@y.example4<");
        foreach (var text in new[] { mail.Text, mail.Html })
        {
            text.ShouldNotContain("\r");
            text.ShouldNotContain(bidi);
        }
    }

    private FakeMailSender Mail => Factory.Services.GetRequiredService<FakeMailSender>();

    private static string NewAddress() => $"r-{Guid.NewGuid():N}@recipient.example";

    private string BaseUrl()
    {
        using var scope = Factory.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<IPublicUrls>().Base;
    }

    private Task<string> CreateAsync(ShareKind kind, string name)
    {
        var shortName = $"s-{Guid.NewGuid():N}"[..12];
        return kind == ShareKind.Page
            ? PageRowSeed.PageAsync(Factory, TestUser.Sam, shortName, name)
            : PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, shortName, name);
    }

    private async Task ShareAsync(ShareKind kind, string itemId, string recipient)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var sam = await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Sam);
        await scope.ServiceProvider.GetRequiredService<IShareNotifier>().QueueAsync(new ShareNotice(kind, itemId, sam.Id, [recipient]));
    }

    private async Task<MailMessageModel> MailAsync(string address)
    {
        var sender = (SignallingMailSender)Factory.Services.GetRequiredService<IMailSender>();
        await sender.WaitUntilAsync(() => Mail.SentTo(address).Count >= 1, WAIT);
        return Mail.SentTo(address).ShouldHaveSingleItem();
    }

    private async Task BarrierAsync()
    {
        var address = NewAddress();
        await SharingApi.PutOkAsync(Client, await SharingApi.CreateDeckAsync(Client), "named", address);
        await MailAsync(address);
    }
}

using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Look;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Accounts.Admin;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Accounts.Profile;
using SlideWorks.WebApi.Features.Accounts.Profile.Views;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Decks.Folders.Views;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.DeviceSessions.Views;
using SlideWorks.WebApi.Features.Join.Views;
using SlideWorks.WebApi.Features.Look;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Features.Usage;
using SlideWorks.WebApi.Features.Usage.Admin;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// The K4 screen records against their JSON examples in src/contracts/screens. Each record is built with every field set
// from the example's own values and serialised with the app's JSON options, so the JSON must equal the example exactly:
// names, nesting, value kinds and the wire values ("agent", "mcp", "link"). JsonShape then checks the nullable paths,
// the same paths the endpoints' tests use on their real responses.
[TestFixture]
public class ScreenRecordShapeTests : ApiTestFixture
{
    [Test]
    public void DecksLibrary_ShouldMatchContract()
    {
        var example = Example("decks-library.json");
        var folders = example.GetProperty("folders").Deserialize<IReadOnlyList<DeckFolderView>>(AppJsonOptions())!;
        DateTimeOffset At(string list, int index) => example.GetProperty(list)[index].GetProperty("updatedAt").GetDateTimeOffset();
        var leadership = folders[0].Id;
        var onboarding = folders[1].Id;
        const string PARENT = "Q4pRv8sT2wXz";
        var view = new DecksLibraryView(
            [
                new DeckRow("7Kq2xYp9LmQa", "ship-smaller", "Ship smaller", "Team offsite · draft", 16,
                    LastChange.From(Entry("Claude", ActorKind.Agent, ActorVia.Mcp, "add_slide", "added slide 16"), isOwner: true),
                    DeckSharing.Link, 0, "2 min ago", "/d/7Kq2xYp9LmQa/ship-smaller", 0, null, null, true, At("decks", 0), null),
                new DeckRow(PARENT, "q4-platform-review", "Q4 platform review", "Leadership update", 22,
                    LastChange.From(Entry("You", ActorKind.Person, ActorVia.Web, null, "changed sharing"), isOwner: true),
                    DeckSharing.Named, 3, "1 h ago", "/d/Q4pRv8sT2wXz/q4-platform-review", 1, null, leadership, false, At("decks", 1), null),
                new DeckRow("Ax7mNc4VqB2e", "q4-appendix", "Q4 appendix", "Backup numbers", 8,
                    LastChange.From(Entry("You", ActorKind.Person, ActorVia.Web, null, "renamed the deck"), isOwner: true),
                    DeckSharing.Named, 3, "Yesterday", "/d/Ax7mNc4VqB2e/q4-appendix", 1, PARENT, null, false, At("decks", 2), null),
                new DeckRow("Bd8uPd2tKm5R", "board-update", "Board update", "For the steering group", 10,
                    LastChange.From(Entry("You", ActorKind.Person, ActorVia.Web, null, "added slide 10"), isOwner: true),
                    DeckSharing.Named, 1, "3 days ago", "/d/Bd8uPd2tKm5R/board-update", 0, null, leadership, false, At("decks", 3), "Hp6nTr2VbK8s"),
            ],
            [
                SharedDeckRow.From(
                    new DeckRow("Ob3nWk1Jn9Ef", "onboarding-week-one", "Onboarding: week one", "For new joiners", 12,
                        LastChange.From(Entry("Cursor", ActorKind.Agent, ActorVia.Mcp, "set_notes", "updated notes"), isOwner: true),
                        DeckSharing.Named, 5, "Yesterday", "/d/Ob3nWk1Jn9Ef/onboarding-week-one", 1, null, onboarding, false, At("sharedWithMe", 0), null),
                    "Alex Chen",
                    new AvatarView("AC", "violet", "https://slideworks.example/avatars/alex-chen.png"),
                    "read",
                    "Payments platform",
                    canTakeOut: false),
                SharedDeckRow.From(
                    new DeckRow("Cs7tR1mQ9wLp", "q4-customer-stories", "Q4 customer stories", "Three case studies", 9,
                        LastChange.From(Entry("Mira Okafor", ActorKind.Person, ActorVia.Web, null, "added slide 9"), isOwner: true),
                        DeckSharing.Named, 4, "2 days ago", "/d/Cs7tR1mQ9wLp/q4-customer-stories", 1, PARENT, null, false, At("sharedWithMe", 1), null),
                    "Mira Okafor",
                    new AvatarView("MO", "teal", "https://slideworks.example/avatars/mira-okafor.png"),
                    "write",
                    through: null,
                    canTakeOut: true),
                SharedDeckRow.From(
                    new DeckRow("Rc5kLv8Nd2Qs", "release-checklist", "Release checklist", "Before every release", 6,
                        LastChange.From(Entry("Alex Chen", ActorKind.Person, ActorVia.Web, null, "changed the title"), isOwner: true),
                        DeckSharing.Named, 2, "3 days ago", "/d/Rc5kLv8Nd2Qs/release-checklist", 0, null, null, true, At("sharedWithMe", 2), null),
                    "Alex Chen",
                    new AvatarView("AC", "violet", "https://slideworks.example/avatars/alex-chen.png"),
                    "read",
                    through: null,
                    canTakeOut: false),
            ],
            folders,
            new ConnectAgent(Show: true, McpUrl: "https://slideworks.example/mcp"));

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "decks-library.json", ScreenShapes.DecksLibrary);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public void DecksLibrary_WhenOptionalFieldsAreNull_ShouldMatchContract()
    {
        var row = new DeckRow("7Kq2xYp9LmQa", "ship-smaller", "Ship smaller", null, 0, null, DeckSharing.Private, 0, "just now", "/d/7Kq2xYp9LmQa/ship-smaller", 0, null, null, false, Clock.GetUtcNow(), null);
        var view = new DecksLibraryView([row], [SharedDeckRow.From(row, "Alex Chen", new AvatarView("AC", "violet", null), "read", through: null, canTakeOut: false)], [], new ConnectAgent(false, "https://slideworks.example/mcp"));

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "decks-library.json", ScreenShapes.DecksLibrary);
        json.GetProperty("sharedWithMe")[0].GetProperty("lastChange").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("decks")[0].GetProperty("sharing").GetString().ShouldBe("private");
    }

    [Test]
    public void DeckPage_ShouldMatchContract()
    {
        var example = Example("deck-page.json");
        var deck = new Deck { Id = "7Kq2xYp9LmQa", Slug = "ship-smaller", Title = "Ship smaller", PartsJson = "[]", Template = "workshop", Palette = "cobalt" };
        var slides = example.GetProperty("slides").EnumerateArray()
            .Select((slide, position) => DeckPageSlide.From(deck, new Slide
            {
                Id = slide.GetProperty("id").GetGuid(),
                DeckId = deck.Id,
                Position = position,
                Layout = slide.GetProperty("layout").GetString()!,
                Part = slide.GetProperty("part").GetInt32(),
                SlotsJson = slide.GetProperty("slots").GetRawText(),
                Notes = StoredNotes(slide),
                Steps = slide.GetProperty("steps").GetInt32(),
                DeepDive = slide.GetProperty("deepDive").GetBoolean(),
            }, Workshop))
            .ToList();
        var sam = new AvatarView("SR", "teal", "https://slideworks.example/avatars/sam-rivera.png");
        var samId = Guid.NewGuid();
        var view = new DeckPageView(
            deck.Id,
            deck.Slug,
            deck.Title,
            "Sam Rivera",
            example.GetProperty("revision").GetInt64(),
            IsOwner: true,
            CanEdit: true,
            CanComment: true,
            Access: "owner",
            PlayUrl: "/d/7Kq2xYp9LmQa/ship-smaller",
            example.GetProperty("join").Deserialize<JoinView>(AppJsonOptions())!,
            SharingSummary.From(DeckSharing.Link, 0, 0),
            [new DeckPart("The cost"), new DeckPart("Slice it"), new DeckPart("Ship it"), new DeckPart("Make it stick")],
            example.GetProperty("look").Deserialize<DeckLookView>(AppJsonOptions())!,
            slides,
            [
                ActivityRow.From(Entry("Claude", ActorKind.Agent, ActorVia.Mcp, "add_slide", "added slide 3 close"), "2 min ago", isOwner: true, viewerId: null, sam),
                ActivityRow.From(Entry("Claude", ActorKind.Agent, ActorVia.Mcp, "set_sharing", "changed sharing: Private → Anyone with the link"), "5 min ago", isOwner: true, viewerId: null, sam),
                ActivityRow.From(Entry("Sam Rivera", ActorKind.Person, ActorVia.Web, null, "renamed the deck to “Ship smaller”", samId), "7 min ago", isOwner: true, viewerId: samId, sam),
                ActivityRow.From(Entry("Claude", ActorKind.Agent, ActorVia.Mcp, "create_deck", "created the deck"), "9 min ago", isOwner: true, viewerId: null, sam),
            ],
            example.GetProperty("findings").Deserialize<IReadOnlyList<SlideFinding>>(AppJsonOptions())!,
            TalkMinutes: 30,
            "Sam Rivera",
            sam,
            example.GetProperty("decksInside").Deserialize<IReadOnlyList<DeckInsideRow>>(AppJsonOptions())!,
            example.GetProperty("files").Deserialize<DeckFilesView>(AppJsonOptions())!);

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "deck-page.json", ScreenShapes.DeckPage);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public void DeckPage_WhenOptionalFieldsAreNull_ShouldMatchContract()
    {
        var deck = new Deck { Id = "7Kq2xYp9LmQa", Slug = "ship-smaller", Title = "Ship smaller", PartsJson = "[]", Template = "workshop", Palette = "cobalt" };
        var slide = DeckPageSlide.From(deck, new Slide { DeckId = deck.Id, Layout = "bullets", SlotsJson = """{ "items": ["One"] }""" }, Workshop);
        var view = new DeckPageView(deck.Id, deck.Slug, deck.Title, null, 0, false, false, false, "read", "/d/7Kq2xYp9LmQa/ship-smaller",
            new JoinView("482913", "482 913", "https://slideworks.live/482913", "slideworks.live", false), SharingSummary.From(DeckSharing.Private, 0, 0), [], LookViews.ForPage(deck, Workshop, Palettes), [slide],
            [ActivityRow.From(Entry("Sam Rivera", ActorKind.Person, ActorVia.Web, null, "created the deck"), "just now", isOwner: true, viewerId: null)], [], TalkMinutes: null, "Sam Rivera", new AvatarView("SR", "teal", null), [], new DeckFilesView([], 20, 52428800));

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "deck-page.json", ScreenShapes.DeckPage);
        json.GetProperty("author").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("slides")[0].GetProperty("headline").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("activity")[0].GetProperty("actorKind").GetString().ShouldBe("person");
        json.GetProperty("activity")[0].GetProperty("via").GetString().ShouldBe("web");
        json.GetProperty("look").GetProperty("logo").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("look").GetProperty("chromeOverrides").GetProperty("tracker").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // The K4 headline rule: the headline slot, else title.title, divider.title, or the first 80 characters of quote.quote.
    [TestCase("bullets", """{ "headline": "Three things", "items": ["One"] }""", "Three things")]
    [TestCase("close", """{ "headline": "Pick one story.\nShip half of it." }""", "Pick one story.\nShip half of it.")]
    [TestCase("title", """{ "kicker": "Offsite", "title": "Ship smaller" }""", "Ship smaller")]
    [TestCase("divider", """{ "title": "Slice it", "sub": "Part two" }""", "Slice it")]
    [TestCase("quote", """{ "quote": "Small batches win.", "attribution": "Sam" }""", "Small batches win.")]
    public void DeckPageSlide_Headline_ShouldFollowTheLayoutsHeadlineRule(string layout, string slots, string expected)
    {
        Slide(layout, slots).Headline.ShouldBe(expected);
    }

    [Test]
    public void DeckPageSlide_WhenQuoteIsLong_ShouldTakeItsFirst80Characters()
    {
        var quote = new string('a', 79) + "bcdef";

        Slide("quote", $$"""{ "quote": "{{quote}}", "attribution": "Sam" }""").Headline.ShouldBe(new string('a', 79) + "b");
    }

    [Test]
    public void DeckPageSlide_WhenThe80thCharacterStartsAnEmoji_ShouldNotSplitIt()
    {
        var quote = new string('a', 79) + "😀 and more";

        Slide("quote", JsonSerializer.Serialize(new { quote, attribution = "Sam" })).Headline.ShouldBe(new string('a', 79));
    }

    [Test]
    public void DeckPageSlide_ShouldLinkRootRelativeToItsNumber()
    {
        var slide = Slide("divider", """{ "title": "Slice it" }""", position: 4);

        slide.Number.ShouldBe(5);
        slide.Link.ShouldBe("/d/7Kq2xYp9LmQa/ship-smaller#5");
    }

    [Test]
    public void Sharing_ShouldMatchContract()
    {
        var example = Example("sharing.json");
        var view = new SharingView(
            DeckSharing.Named,
            ["alex@team.example", "mira@team.example"],
            "https://slideworks.example/d/7Kq2xYp9LmQa/ship-smaller",
            SharingLastChange.From(Entry("Claude", ActorKind.Agent, ActorVia.Mcp, "set_sharing", "changed sharing"), "just now"),
            new SharingOwnerView("sam@team.example", "Sam Rivera", new AvatarView("SR", "teal", "https://slideworks.example/avatars/sam-rivera.png")),
            [
                new SharingPersonView("alex@team.example", "Alex Chen", new AvatarView("AC", "blue", "https://slideworks.example/avatars/alex-chen.png"), "write"),
                new SharingPersonView("mira@team.example", null, null, "read"),
            ],
            [new SharingTeamView("grp_Pm4tQx8Vn2Ra", "Payments platform", "read", 14, 12, false)],
            new DirectoryView("Team directory", "20 minutes ago", false),
            DecksInside: 0,
            Inside: new SharingInsideView("Planning series", SharingSummary.From(DeckSharing.Named, 3, 1)));

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "sharing.json", ScreenShapes.Sharing);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        JsonShape.AssertMatches(Serialise(view with { LastChange = null, Viewers = [], People = [], Teams = [], Directory = null, Inside = null }), "sharing.json", ScreenShapes.Sharing);
        JsonShape.AssertMatches(Serialise(view with { Inside = view.Inside! with { Title = null } }), "sharing.json", ScreenShapes.Sharing);
    }

    [Test]
    public void AdminBackups_ShouldMatchContract()
    {
        var example = Example("admin-backups.json");
        var view = example.Deserialize<AdminBackupsView>(AppJsonOptions())!;

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "admin-backups.json", ScreenShapes.AdminBackups);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        JsonShape.AssertMatches(Serialise(view with { Settings = null, Runs = [] }), "admin-backups.json", ScreenShapes.AdminBackups);
        // Amazon's own S3 has no endpoint address.
        var destination = view.Settings!.Destination;
        destination.S3!.EndpointUrl.ShouldNotBeNull();
        var amazon = destination with { S3 = destination.S3 with { EndpointUrl = null } };
        JsonShape.AssertMatches(
            Serialise(view with { Settings = view.Settings with { Destination = amazon } }), "admin-backups.json", ScreenShapes.AdminBackups);
    }

    [Test]
    public void AdminBackupsFolder_ShouldMatchContract()
    {
        var example = Example("admin-backups-folder.json");
        var view = example.Deserialize<AdminBackupsView>(AppJsonOptions())!;

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "admin-backups-folder.json", ScreenShapes.AdminBackupsFolder);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public void DecksTrash_ShouldMatchContract()
    {
        var example = Example("decks-trash.json");
        var view = new DecksTrashView([new DeletedDeckRow("7Kq2xYp9LmQa", "Planning draft", "Deleted 5 min ago", ["Planning appendix"])]);

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "decks-trash.json", ScreenShapes.DecksTrash);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public void DeckMove_ShouldMatchContract()
    {
        var example = Example("deck-move.json");
        var view = new DeckMoveResult("Q4pRv8sT2wXz", "7Kq2xYp9LmQa", "fld_7Hn2Qw9LpXc4", SharingSummary.From(DeckSharing.Named, 3, 1));

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "deck-move.json", ScreenShapes.DeckMove);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        JsonShape.AssertMatches(Serialise(new DeckMoveResult(null, null, null, null)), "deck-move.json", ScreenShapes.DeckMove);
    }

    // The PUT body is { level, viewers }, read with the app's JSON options.
    [Test]
    public void SharingUpdate_ShouldReadThePutBody()
    {
        var update = JsonSerializer.Deserialize<SharingUpdate>("""{ "level": "named", "viewers": ["alex@team.example"] }""", AppJsonOptions())!;

        update.Level.ShouldBe(DeckSharing.Named);
        update.Viewers.ShouldBe(["alex@team.example"]);
    }

    // An enum is read by its wire name only: a number, or a number in a string, is not a level.
    [TestCase("1")]
    [TestCase("\"1\"")]
    public void SharingUpdate_WhenLevelIsANumber_ShouldBeRefused(string level)
    {
        var body = $$"""{ "level": {{level}}, "viewers": [] }""";

        Should.Throw<JsonException>(() => JsonSerializer.Deserialize<SharingUpdate>(body, AppJsonOptions()));
    }

    // GET /api/me is real already: the shape test checks the response
    // for shape only, and the record with every field set.
    [Test]
    public void Profile_ShouldMatchContract()
    {
        var example = Example("profile.json");
        var view = new ProfileView(
            new IdentityPanel("Sam Rivera", "sam@team.example", new AvatarView("SR", "teal", "/api/people/0b9c1d42-5a77-4f0e-9d3a-6c1e2f8a7b10/photo/q7Xk2mP9aLw4"), "teal", AvatarColours.Keys, true),
            new AccountPanel("Europe/London", [new TimeZoneOption("Europe/London", "(UTC+00:00) London"), new TimeZoneOption("America/New_York", "(UTC-05:00) New York")], true, "/admin/users"),
            [
                new AgentRow(Guid.Parse("3f2b7c84-1d5e-4a90-8b6f-9e0d4c7a2b15"), "Claude", "3 days ago", "2 min ago"),
                new AgentRow(Guid.Parse("8a1e5d36-7c42-4f09-b2d8-5e6f0a9c3d71"), "Cursor", "Unknown", null),
            ],
            [new DeviceRow(Guid.Parse("0e9d8c7b-6a5f-4e3d-8c2b-1a0f9e8d7c6b"), "Pixel 9", "Yesterday", "1 h ago", false)],
            "https://slideworks.example/mcp");

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "profile.json", ScreenShapes.Profile);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public async Task Me_ShouldMatchContract()
    {
        var response = await Client.GetFromJsonAsync<JsonElement>("/api/me");

        JsonShape.AssertMatches(response, "me.json", ScreenShapes.Me);
        var record = Serialise(new MeView("sam@team.example", "Sam Rivera", "https://slideworks.example/avatars/sam-rivera.png", new AvatarView("SR", "teal", "https://slideworks.example/avatars/sam-rivera.png"), "Europe/London", "approved", false, 0, false, new UsageView("3f0c9c1e-6a3b-4c55-8f0e-2b7f7f3f9a21", "https://shiplean.app/v1/findings"), false));
        JsonShape.AssertMatches(record, "me.json");
        SameJson(record, Example("me.json")).ShouldBeTrue(Differs(record, Example("me.json")));
    }

    [Test]
    public void AdminUsage_ShouldMatchContract()
    {
        var record = Serialise(new AdminUsageView(true, false, "https://shiplean.app/v1/findings"));

        SameJson(record, Example("admin-usage.json")).ShouldBeTrue(Differs(record, Example("admin-usage.json")));
    }

    [Test]
    public void AdminUsers_ShouldMatchContract()
    {
        var example = Example("admin-users.json");
        var users = example.GetProperty("users").EnumerateArray()
            .Select(row => new AdminUserRow(
                row.GetProperty("id").GetGuid(),
                row.GetProperty("name").GetString()!,
                row.GetProperty("email").GetString()!,
                row.GetProperty("pictureUrl").GetString(),
                row.GetProperty("avatar").Deserialize<AvatarView>(AppJsonOptions())!,
                row.GetProperty("access").GetString()!,
                row.GetProperty("isAdmin").GetBoolean(),
                row.GetProperty("isSelf").GetBoolean(),
                row.GetProperty("requestedLabel").GetString()!,
                row.GetProperty("changedLabel").GetString(),
                row.GetProperty("changedBy").GetString()))
            .ToList();
        var view = new AdminUsersView(
            users,
            example.GetProperty("pendingCount").GetInt32(),
            example.GetProperty("adminCount").GetInt32(),
            example.GetProperty("total").GetInt32(),
            example.GetProperty("page").GetInt32(),
            example.GetProperty("pageSize").GetInt32());
        var json = Serialise(view);

        JsonShape.AssertMatches(json, "admin-users.json", ScreenShapes.AdminUsers);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        users.Select(row => row.Access).ShouldBe(["pending", "approved", "approved", "rejected"]);
    }

    [Test]
    public void DeviceSessionsSample_WhenRoundTripped_ShouldMatchRecord()
    {
        var example = Example("device-sessions.json");
        var view = example.Deserialize<DeviceSessionsView>(AppJsonOptions()).ShouldNotBeNull();
        var json = Serialise(view);

        JsonShape.AssertMatches(json, "device-sessions.json", ScreenShapes.DeviceSessions);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        view.Devices.Select(row => row.Current).ShouldBe([true, false]);
    }

    [Test]
    public void DeviceSessionCodeSample_WhenRoundTripped_ShouldMatchRecord()
    {
        var example = Example("device-session-code.json");
        var view = example.Deserialize<DeviceSignInCodeView>(AppJsonOptions()).ShouldNotBeNull();
        var json = Serialise(view);

        JsonShape.AssertMatches(json, "device-session-code.json", ScreenShapes.DeviceSessionCode);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        view.OpenAppUrl.ShouldMatch("^slideworks://signed-in\\?code=[A-Za-z0-9_-]{43}&state=[A-Za-z0-9_-]{16,128}&iss=https%3A%2F%2F[^&]+$");
    }

    [Test]
    public void DeviceSessionExchangeSample_WhenRoundTripped_ShouldMatchRecord()
    {
        var example = Example("device-session-exchange.json");
        var view = example.Deserialize<DeviceSessionExchangeView>(AppJsonOptions()).ShouldNotBeNull();
        var json = Serialise(view);

        JsonShape.AssertMatches(json, "device-session-exchange.json", ScreenShapes.DeviceSessionExchange);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        view.Secret.ShouldMatch("^swd_[A-Za-z0-9_-]{43}$");
        SameJson(json.GetProperty("me"), Example("me.json")).ShouldBeTrue(Differs(json.GetProperty("me"), Example("me.json")));
    }

    // SW-943 K9: the admin translations view, built from the sample's values. The wire names of the shared enums are
    // pinned: "hyMt2", "translateGemma", "up", "down", "fallbackToDefault", "override", "default" and "ok".
    [Test]
    public void AdminTranslations_ShouldMatchContract()
    {
        var example = Example("admin-translations.json");
        var view = AdminTranslationsViewOf(example);
        var (models, pairs, languages, routes) = (view.Models, view.Pairs, view.Languages, view.Routes);
        var json = Serialise(view);

        JsonShape.AssertMatches(json, "admin-translations.json", ScreenShapes.AdminTranslations);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        models.Select(card => (card.Adapter, card.Health)).ShouldBe([(ModelAdapter.HyMt2, ModelHealthState.Up), (ModelAdapter.TranslateGemma, ModelHealthState.Down)]);
        json.GetProperty("models").EnumerateArray().Select(card => card.GetProperty("adapter").GetString()).ShouldBe(["hyMt2", "translateGemma"]);
        pairs.Select(row => row.EffectiveKind).ShouldBe([RouteKind.FallbackToDefault, RouteKind.FallbackToDefault, RouteKind.FallbackToDefault, RouteKind.Override]);
        json.GetProperty("pairs")[0].GetProperty("effectiveKind").GetString().ShouldBe("fallbackToDefault");
        pairs.Count(row => !row.ModelConfigured).ShouldBe(1);
        languages.Select(language => language.Code).ShouldContain("yue");
        routes.Count.ShouldBe(languages.Count * (languages.Count - 1) / 2);
        routes.ShouldAllBe(cell => string.CompareOrdinal(cell.A, cell.B) < 0);
        json.GetProperty("routes").EnumerateArray().Select(cell => cell.GetProperty("kind").GetString()).Distinct().Order(StringComparer.Ordinal)
            .ShouldBe(["default", "fallbackToDefault", "override"]);
        json.GetProperty("routes")[0].GetProperty("reason").GetString().ShouldBe("ok");
        json.GetProperty("openRouterKeySet").GetBoolean().ShouldBeTrue();
        json.GetProperty("openRouterModels").GetArrayLength().ShouldBe(0);
        json.GetProperty("removedModels").GetArrayLength().ShouldBe(0);
    }

    // SW-1261 C5: the second sample, an OpenRouter model down for credit and a pair on a removed model, built from its values.
    // "openRouter" is pinned as the adapter's wire name.
    [Test]
    public void AdminTranslationsWithOpenRouter_ShouldMatchContract()
    {
        var example = Example("admin-translations-openrouter.json");
        var view = AdminTranslationsViewOf(example);

        var json = Serialise(view);

        JsonShape.AssertMatches(json, "admin-translations-openrouter.json", ScreenShapes.AdminTranslations);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        view.Models.Select(card => card.Adapter).ShouldBe([ModelAdapter.HyMt2, ModelAdapter.TranslateGemma, ModelAdapter.OpenRouter]);
        json.GetProperty("models")[2].GetProperty("adapter").GetString().ShouldBe("openRouter");
        view.Models[2].Glossary.ShouldBeTrue();
        view.OpenRouterModels.Select(entry => entry.Id).ShouldBe(view.Models.Where(card => card.Adapter == ModelAdapter.OpenRouter).Select(card => card.Id));
        view.RemovedModels.Select(entry => entry.Id).ShouldBe(["or-gpt-4.1-nano"]);
        view.Pairs.Select(row => row.ModelId).ShouldContain("or-gpt-4.1-nano");
        view.OpenRouterModels[0].CreditLeft.ShouldNotBeNull();
        view.OpenRouterModels[0].HealthHint.ShouldNotBeNull();
        view.OpenRouterModels[0].AddedBy.ShouldNotBeNull();
    }

    // SW-943 K9: Try it's result, built from the sample's values, with its outcome and route pinned on the wire.
    [Test]
    public void AdminTranslationsTry_ShouldMatchContract()
    {
        var example = Example("admin-translations-try.json");
        var result = new TranslationTryResult(
            Wire<TranslationOutcome>(example.GetProperty("outcome")),
            example.GetProperty("text").GetString(),
            example.GetProperty("modelId").GetString(),
            Wire<RouteKind>(example.GetProperty("via")),
            example.GetProperty("ms").GetInt32(),
            example.GetProperty("tokensIn").GetInt32(),
            example.GetProperty("tokensOut").GetInt32(),
            example.GetProperty("glossarySent").GetBoolean(),
            example.GetProperty("slotWaitMs").GetInt32());

        var json = Serialise(result);

        JsonShape.AssertMatches(json, "admin-translations-try.json", ScreenShapes.AdminTranslationsTry);
        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        (result.Outcome, result.Via).ShouldBe((TranslationOutcome.Translated, RouteKind.FallbackToDefault));
        json.GetProperty("outcome").GetString().ShouldBe("translated");
        json.GetProperty("via").GetString().ShouldBe("fallbackToDefault");
    }

    private static int? OptionalInt(JsonElement value) => value.ValueKind == JsonValueKind.Null ? null : value.GetInt32();

    private AdminTranslationsView AdminTranslationsViewOf(JsonElement example)
    {
        var models = example.GetProperty("models").EnumerateArray()
            .Select(card => new AdminModelCard(
                card.GetProperty("id").GetString()!,
                card.GetProperty("displayName").GetString()!,
                Wire<ModelAdapter>(card.GetProperty("adapter")),
                Strings(card.GetProperty("languages")),
                card.GetProperty("glossary").GetBoolean(),
                Wire<ModelHealthState>(card.GetProperty("health")),
                card.GetProperty("healthLabel").GetString()!,
                card.GetProperty("calls").GetInt32(),
                OptionalInt(card.GetProperty("p50Ms")),
                OptionalInt(card.GetProperty("p95Ms")),
                card.GetProperty("slotsBusy").GetInt32(),
                card.GetProperty("slots").GetInt32(),
                card.GetProperty("timeoutMs").GetInt32(),
                card.GetProperty("endpoint").GetString()!,
                card.GetProperty("licence").GetString()))
            .ToList();
        var languages = example.GetProperty("languages").EnumerateArray()
            .Select(language => new AdminLanguage(
                language.GetProperty("code").GetString()!,
                language.GetProperty("name").GetString()!,
                language.GetProperty("englishName").GetString()!))
            .ToList();
        var pairs = example.GetProperty("pairs").EnumerateArray()
            .Select(row => new AdminPairRow(
                row.GetProperty("a").GetString()!,
                row.GetProperty("b").GetString()!,
                row.GetProperty("modelId").GetString()!,
                row.GetProperty("modelConfigured").GetBoolean(),
                row.GetProperty("modelSupportsPair").GetBoolean(),
                row.GetProperty("modelUp").GetBoolean(),
                row.GetProperty("sameAsDefault").GetBoolean(),
                row.GetProperty("effectiveModelId").GetString(),
                Wire<RouteKind>(row.GetProperty("effectiveKind")),
                row.GetProperty("changedLabel").GetString()!,
                row.GetProperty("changedBy").GetString()))
            .ToList();
        var routes = example.GetProperty("routes").EnumerateArray()
            .Select(cell => new AdminRouteCell(
                cell.GetProperty("a").GetString()!,
                cell.GetProperty("b").GetString()!,
                cell.GetProperty("modelId").GetString(),
                Wire<RouteKind>(cell.GetProperty("kind")),
                Wire<RouteReason>(cell.GetProperty("reason"))))
            .ToList();
        var openRouterModels = example.GetProperty("openRouterModels").EnumerateArray()
            .Select(entry => new AdminOpenRouterModel(
                entry.GetProperty("id").GetString()!,
                entry.GetProperty("remoteModel").GetString()!,
                entry.GetProperty("denyDataCollection").GetBoolean(),
                entry.GetProperty("reasoningOff").GetBoolean(),
                entry.GetProperty("creditLeft").GetString(),
                entry.GetProperty("healthHint").GetString(),
                entry.GetProperty("addedLabel").GetString()!,
                entry.GetProperty("addedBy").GetString()))
            .ToList();
        var removedModels = example.GetProperty("removedModels").EnumerateArray()
            .Select(entry => new AdminRemovedModel(entry.GetProperty("id").GetString()!, entry.GetProperty("displayName").GetString()!))
            .ToList();
        return new AdminTranslationsView(
            models,
            example.GetProperty("defaultModelId").GetString(),
            Strings(example.GetProperty("defaultMissing")),
            languages,
            pairs,
            routes,
            example.GetProperty("openRouterKeySet").GetBoolean(),
            openRouterModels,
            removedModels,
            example.GetProperty("captionDebug").GetBoolean(),
            example.GetProperty("translationLog").GetBoolean());
    }

    private static DeckPageSlide Slide(string layout, string slots, int position = 0) => DeckPageSlide.From(
        new Deck { Id = "7Kq2xYp9LmQa", Slug = "ship-smaller", Title = "Ship smaller", PartsJson = "[]", Template = "workshop", Palette = "cobalt" },
        new Slide { DeckId = "7Kq2xYp9LmQa", Position = position, Layout = layout, SlotsJson = slots },
        Workshop);

    // The template those decks are on, as ITemplates resolves it: it finds each slide's layout for the surface.
    private static ResolvedTemplate Workshop => BuiltInTemplates.Resolve(new TemplateCatalogue().Find("workshop")!);

    private static ActivityEntryRow Entry(string actor, ActorKind kind, ActorVia via, string? tool, string summary, Guid? userId = null) => new()
    {
        ActorUserId = userId,
        DeckId = "7Kq2xYp9LmQa",
        ActorName = actor,
        ActorKind = kind.ToString(),
        Via = via.ToString(),
        Tool = tool,
        Summary = summary,
    };

    private IPaletteCatalogue Palettes => Factory.Services.GetRequiredService<IPaletteCatalogue>();

    private JsonSerializerOptions AppJsonOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private JsonElement Serialise<T>(T record) => JsonSerializer.SerializeToElement(record, AppJsonOptions());

    // The example shows notes as the owner reads them (D16): a deep dive's notes carry the skip prefix on read, and the
    // stored notes never do. Strip the prefix to get what the database holds, so the record test pins the prefix.
    private static string? StoredNotes(JsonElement slide)
    {
        var notes = slide.GetProperty("notes").GetString();
        const string PREFIX = "Deep dive. Skip if short of time. ";
        return slide.GetProperty("deepDive").GetBoolean() && notes!.StartsWith(PREFIX, StringComparison.Ordinal)
            ? notes[PREFIX.Length..]
            : notes;
    }

    // A shared enum read from its wire name with the app's options, so the test also proves the app reads what it writes.
    private T Wire<T>(JsonElement value) where T : struct, Enum => value.Deserialize<T>(AppJsonOptions());

    private static IReadOnlyList<string> Strings(JsonElement array) => array.EnumerateArray().Select(item => item.GetString()!).ToList();

    private static JsonElement Example(string file) =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));

    private static bool SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()));

    private static string Differs(JsonElement actual, JsonElement example) =>
        $"The record's JSON differs from the example.\nRecord:  {actual.GetRawText()}\nExample: {example.GetRawText()}";
}

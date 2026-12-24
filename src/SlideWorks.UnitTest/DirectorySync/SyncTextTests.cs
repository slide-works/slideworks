using System.Text;

namespace SlideWorks.UnitTest.DirectorySync;

// Names, ids and emails are text from somewhere else: kept as they are, never run, and no address is ever printed.
[TestFixture]
public class SyncTextTests
{
    private ScimStandIn _slideWorks = null!;
    private SyncTool _tool = null!;

    [SetUp]
    public void SetUp()
    {
        _slideWorks = new ScimStandIn();
        _tool = SyncTool.For(_slideWorks);
    }

    [TearDown]
    public void TearDown()
    {
        _tool.Dispose();
        _slideWorks.Dispose();
    }

    [Test]
    public async Task Run_WhenTheInputStartsWithAByteOrderMark_ShouldReadIt()
    {
        byte[] input = [0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes(Pull.Of(Pull.Team("t1", "Team 1", "sam@example.com")))];

        var outcome = await _tool.RunAsync(input);

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Single().Name.ShouldBe("Team 1");
    }

    [Test]
    public async Task Run_WhenNamesLookLikeShell_ShouldKeepThemAndRunNothing()
    {
        var marker = Path.Combine(_tool.Folder, "ran");
        string[] names =
        [
            "\"Quoted\" 'team'", $"$(id) $(touch {marker})", $"`touch {marker}`", "Tab\there", "Two\nlines", "-rf *",
            "Back\\slash\\n", "@/etc/hostname", "Équipe 🚀",
        ];
        var pull = Pull.Of([.. names.Select((n, i) => Pull.Team($"{n} {i}", n, "sam@example.com"))]);

        var first = await _tool.RunAsync(pull);

        first.ExitCode.ShouldBe(0, first.Errors);
        _slideWorks.Groups.Select(g => g.Name).ShouldBe(names);
        _slideWorks.Groups.Select(g => g.ExternalId).ShouldBe(names.Select((n, i) => $"{n} {i}"));
        File.Exists(marker).ShouldBeFalse();
        _slideWorks.ForgetRequests();

        (await _tool.RunAsync(pull)).ExitCode.ShouldBe(0);

        _slideWorks.Writes.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenIdsDifferOnlyInCase_ShouldKeepBothTeams()
    {
        _slideWorks.Seed("pay", "Payments", "sam@example.com");

        var outcome = await _tool.RunAsync(Pull.Of(
            Pull.Team("pay", "Payments", "sam@example.com"),
            Pull.Team("PAY", "Payments too", "mira@example.com")));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Select(g => g.ExternalId).ShouldBe(["pay", "PAY"]);
        _slideWorks.Writes.Single().Method.ShouldBe("POST");
    }

    [Test]
    public async Task Run_WhenAnEmailIsListedTwiceInDifferentCase_ShouldSendItOnce()
    {
        var outcome = await _tool.RunAsync(Pull.Of(
            Pull.Team("t1", " Team 1 ", "Sam@Example.com", " sam@example.com\n", "SAM@EXAMPLE.COM")));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Single().Name.ShouldBe("Team 1");
        _slideWorks.Writes.Single().Body.ShouldContain("""
            "members":[{"value":"sam@example.com"}]
            """);
        _slideWorks.Report["membersAdded"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Run_WhenAnEmailHasANonAsciiCapital_ShouldChangeNothingTheSecondTime()
    {
        var pull = Pull.Of(Pull.Team("t1", "Team 1", "Élodie@Exämple.com", "İlker@example.com", "ΣΟΦΙΑ@example.com"));

        var first = await _tool.RunAsync(pull);

        first.ExitCode.ShouldBe(0, first.Errors);
        _slideWorks.Groups.Single().Members.ShouldContain("élodie@exämple.com");
        _slideWorks.ForgetRequests();

        (await _tool.RunAsync(pull)).ExitCode.ShouldBe(0);

        _slideWorks.Requests.ShouldNotBeEmpty();
        _slideWorks.Writes.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenSomeEntriesAreNotEmails_ShouldSkipAndCountThemWithoutPrintingThem()
    {
        string[] bad =
        [
            "sam", "sam@", "@example.com", "Sam <sam@example.com>", "sam@@example.com", "a b@example.com",
            ".sam@example.com", "sam..r@example.com", "sam@example.com.", "sam,mira@example.com", "sam@[1.2.3.4]",
            "\"sam\"@example.com", $"{new string('a', 250)}@example.com", "sam\u0001@example.com",
        ];

        var outcome = await _tool.RunAsync(Pull.Of(Pull.Team("t1", "Team 1", [.. bad, "mira.o+x@example.co.uk"])));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Single().Members.ShouldBe(["mira.o+x@example.co.uk"]);
        outcome.Errors.ShouldContain($"Skipped {bad.Length} entries that aren't email addresses.");
        outcome.Errors.ShouldNotContain("@");
    }
}

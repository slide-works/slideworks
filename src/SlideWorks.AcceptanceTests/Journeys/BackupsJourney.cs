using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// An admin sets up backups to a folder in the browser: tests it, saves with a passphrase, presses Back up now and sees
// the run done. The schedule is left off, as the app is shared with the other journeys.
public class BackupsJourney : AcceptanceTest
{
    private const string PASSPHRASE = "made-up passphrase one";

    private string _destination = "";

    [SetUp]
    public void CreateDestination() => _destination = Directory.CreateTempSubdirectory("slideworks-backup-journey-").FullName;

    [TearDown]
    public void DeleteDestination() => Directory.Delete(_destination, recursive: true);

    [Test]
    public async Task Backups_WhenSetUpByAnAdmin_ShouldShowADoneBackup()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        var backups = new AdminBackupsPage(Page);
        await backups.GotoAsync();

        await backups.FolderChoice.ClickAsync();
        await backups.FolderPath.FillAsync(_destination);
        await backups.TestConnection.ClickAsync();
        await Expect(backups.TestResult).ToHaveTextAsync($"Wrote, read and deleted a test file in '{_destination}'.");

        await backups.Enabled.UncheckAsync();
        await backups.Passphrase.FillAsync(PASSPHRASE);
        await backups.PassphraseAgain.FillAsync(PASSPHRASE);
        await backups.Save.ClickAsync();
        await Expect(backups.Saved).ToBeVisibleAsync();

        await backups.RunNow.ClickAsync();

        await Expect(backups.Run).ToHaveCountAsync(1);
        // The server's words for a finished run, with the schedule off.
        await Expect(backups.Detail).ToHaveTextAsync(
            new Regex(@"^Last backup .+\. The schedule is off\.$"), new() { Timeout = 60_000 });
        await Expect(backups.RunMessage).ToHaveCountAsync(0);
        Directory.EnumerateFiles(_destination, "*.slbk", SearchOption.AllDirectories).ShouldHaveSingleItem();
    }
}

using System.Text.Json;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// An admin turns usage counts off on Admin › Usage counts and on again (SW-2307), in the built app. GET /api/me is what
// tells every page whether to send. The switch is the whole server's, so nothing else runs beside it.
[NonParallelizable]
public class Sw2307UsageCountsJourneyTests : AcceptanceTest
{
    [Test]
    public async Task Admin_WhenTurningUsageCountsOffAndOn_ShouldStopAndStartThem()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        var usage = new AdminUsagePage(Page);
        await usage.GotoAsync();
        await Expect(usage.Toggle).ToBeCheckedAsync();

        await usage.Toggle.ClickAsync();

        await Expect(usage.Toggle).Not.ToBeCheckedAsync();
        await Page.ReloadAsync();
        await Expect(usage.Toggle).ToBeEnabledAsync();
        await Expect(usage.Toggle).Not.ToBeCheckedAsync();
        (await SendsAsync()).ShouldBeFalse();

        await usage.Toggle.ClickAsync();

        await Expect(usage.Toggle).ToBeCheckedAsync();
        (await SendsAsync()).ShouldBeTrue();
        // An admin has answered, so the notice is gone from the other pages too.
        await new DecksPage(Page).GotoAsync();
        await Expect(new DecksPage(Page).Library).ToBeVisibleAsync();
        await Expect(usage.Notice).ToHaveCountAsync(0);
    }

    private async Task<bool> SendsAsync()
    {
        var me = await Page.APIRequest.GetAsync("/api/me");
        return (await me.JsonAsync())!.Value.GetProperty("usage").ValueKind == JsonValueKind.Object;
    }
}

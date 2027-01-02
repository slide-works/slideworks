namespace SlideWorks.AcceptanceTests;

// The guard itself (SW-2190): if browsers could reach the internet again, or the proxy stopped recording, these fail.
public class OutsideProxyTests : AcceptanceTest
{
    [TestCase("http://outside.example/collect", "http://outside.example/collect")]
    [TestCase("https://outside.example/collect", "outside.example:443")]
    public async Task Fetch_WhenTheAddressIsOutside_ShouldBeRecorded(string url, string recorded)
    {
        await Page.GotoAsync("/signin");

        await Page.EvaluateAsync("url => fetch(url, { mode: 'no-cors' }).catch(() => undefined)", url);

        AcceptanceApp.Outside.Take().ShouldContain(recorded);
    }

    // A route misses this request. @shiplean/findings sends its last one this way.
    [Test]
    public async Task Fetch_WhenSentAsThePageIsLeft_ShouldBeRecorded()
    {
        await Page.GotoAsync("/signin");
        await Page.EvaluateAsync(
            "() => addEventListener('pagehide', () => void fetch('http://outside.example/leaving', { mode: 'no-cors', keepalive: true }))");

        await LeavePageAsync();

        var recorded = AcceptanceApp.Outside.WhenTriedAsync("outside.example/leaving");
        (await Task.WhenAny(recorded, Task.Delay(TimeSpan.FromSeconds(10)))).ShouldBe(recorded, "The request never reached the proxy.");
        AcceptanceApp.Outside.Take().ShouldContain("http://outside.example/leaving");
    }

    [Test]
    public async Task Fetch_WhenTheAddressIsTheApp_ShouldGetItsAnswer()
    {
        await Page.GotoAsync("/signin");

        var status = await Page.EvaluateAsync<int>("() => fetch('/health').then(answer => answer.status)");

        status.ShouldBe(200);
    }
}

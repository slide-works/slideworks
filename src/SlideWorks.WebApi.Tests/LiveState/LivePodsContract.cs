using System.Text.RegularExpressions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

// What every ILivePods does (C5).
public abstract partial class LivePodsContract
{
    protected abstract ILivePods Pods { get; }

    [GeneratedRegex("^[0-9a-f]{32}$")]
    private static partial Regex HexId();

    [Test]
    public void Id_WhenTheProcessStarted_ShouldBe32Hex()
    {
        HexId().IsMatch(Pods.Id).ShouldBeTrue(Pods.Id);
    }

    [Test]
    public async Task Alive_WhenAskedAboutThisPodAndAStranger_ShouldListOnlyThisPod()
    {
        var alive = await Pods.AliveAsync([Pods.Id, Guid.NewGuid().ToString("N")]);

        alive.ShouldBe([Pods.Id]);
    }
}

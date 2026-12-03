using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// The words on a model card for every state and cause, and the hints (SW-1261 C5).
[TestFixture]
public class HealthLabelsTests
{
    private readonly FakeTimeProvider _time = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public void For_WhenUp_ShouldSayReachable()
    {
        HealthLabels.For(new ModelHealthStatus(ModelHealthState.Up, null), _time).ShouldBe("Reachable");
    }

    [Test]
    public void For_WhenUnknown_ShouldSayNotCheckedYet()
    {
        HealthLabels.For(new ModelHealthStatus(ModelHealthState.Unknown, null), _time).ShouldBe("Not checked yet");
    }

    [TestCase(ModelDownCause.Unreachable, "Unreachable for 4 min")]
    [TestCase(ModelDownCause.KeyRefused, "OpenRouter refused the key for 4 min")]
    [TestCase(ModelDownCause.OutOfCredit, "Out of OpenRouter credit for 4 min")]
    [TestCase(ModelDownCause.NoKey, "No OpenRouter key on the server")]
    [TestCase(ModelDownCause.BadAnswer, "OpenRouter's key check sent an answer SlideWorks couldn't read for 4 min")]
    public void For_WhenDown_ShouldWordTheCause(ModelDownCause cause, string label)
    {
        HealthLabels.For(Down(cause, TimeSpan.FromSeconds(4 * 60 + 59)), _time).ShouldBe(label);
    }

    [TestCase(ModelDownCause.Unreachable, "Unreachable for 1 min")]
    [TestCase(ModelDownCause.KeyRefused, "OpenRouter refused the key for 1 min")]
    [TestCase(ModelDownCause.OutOfCredit, "Out of OpenRouter credit for 1 min")]
    [TestCase(ModelDownCause.BadAnswer, "OpenRouter's key check sent an answer SlideWorks couldn't read for 1 min")]
    public void For_WhenDownUnderAMinute_ShouldSayAtLeastOneMinute(ModelDownCause cause, string label)
    {
        HealthLabels.For(Down(cause, TimeSpan.FromSeconds(5)), _time).ShouldBe(label);
    }

    [TestCase(ModelDownCause.KeyRefused, "Check Translation__OpenRouter__ApiKey on the server.")]
    [TestCase(ModelDownCause.NoKey, "Set Translation__OpenRouter__ApiKey on the server.")]
    [TestCase(ModelDownCause.OutOfCredit, "Add credit, or raise this key's limit, on OpenRouter.")]
    public void HintFor_WhenDownForAFixableCause_ShouldGiveTheHint(ModelDownCause cause, string hint)
    {
        HealthLabels.HintFor(Down(cause, TimeSpan.Zero)).ShouldBe(hint);
    }

    [TestCase(ModelDownCause.Unreachable)]
    [TestCase(ModelDownCause.BadAnswer)]
    public void HintFor_WhenDownUnreachableOrBadAnswer_ShouldBeNull(ModelDownCause cause)
    {
        HealthLabels.HintFor(Down(cause, TimeSpan.Zero)).ShouldBeNull();
    }

    [Test]
    public void HintFor_WhenUp_ShouldBeNull()
    {
        HealthLabels.HintFor(new ModelHealthStatus(ModelHealthState.Up, null)).ShouldBeNull();
    }

    private ModelHealthStatus Down(ModelDownCause cause, TimeSpan ago)
    {
        var since = _time.GetUtcNow();
        _time.Advance(ago);
        return new ModelHealthStatus(ModelHealthState.Down, since, cause);
    }
}

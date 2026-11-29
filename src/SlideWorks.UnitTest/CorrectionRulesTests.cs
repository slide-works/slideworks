using SlideWorks.Core.Captions;

namespace SlideWorks.UnitTest;

[TestFixture]
public class CorrectionRulesTests
{
    [Test]
    public void Apply_WhenHeardDiffersInCase_ShouldReplace()
    {
        CorrectionRules.Apply("we use Cube today", [new DeckCorrection("cube", "kube")]).ShouldBe("we use kube today");
    }

    [Test]
    public void Apply_WhenHeardIsInsideAnotherWord_ShouldLeaveIt()
    {
        CorrectionRules.Apply("cubes and cube", [new DeckCorrection("cube", "kube")]).ShouldBe("cubes and kube");
    }

    [Test]
    public void Apply_WhenHeardsOverlap_ShouldPreferLongest()
    {
        var corrections = new[] { new DeckCorrection("cube", "kube"), new DeckCorrection("cube control", "kubectl") };

        CorrectionRules.Apply("run cube control now", corrections).ShouldBe("run kubectl now");
    }

    [Test]
    public void Apply_WhenHeardHasThai_ShouldReplaceSubstring()
    {
        CorrectionRules.Apply("ใช้คิวบ์เนติสวันนี้", [new DeckCorrection("คิวบ์เนติส", "Kubernetes")]).ShouldBe("ใช้Kubernetesวันนี้");
    }

    [Test]
    public void Apply_WhenReplacementContainsAnotherHeard_ShouldNotReplaceAgain()
    {
        var corrections = new[] { new DeckCorrection("a", "b"), new DeckCorrection("b", "c") };

        CorrectionRules.Apply("a b", corrections).ShouldBe("b c");
    }

    [Test]
    public void Apply_WhenHeardHasRegexCharacters_ShouldMatchLiterally()
    {
        CorrectionRules.Apply("see a.b and axb", [new DeckCorrection("a.b", "ok")]).ShouldBe("see ok and axb");
    }

    [Test]
    public void Apply_WhenListEmpty_ShouldReturnTextUnchanged()
    {
        CorrectionRules.Apply("anything", []).ShouldBe("anything");
    }
}

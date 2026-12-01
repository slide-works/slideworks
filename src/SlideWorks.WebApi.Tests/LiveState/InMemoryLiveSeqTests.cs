using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
public class InMemoryLiveSeqTests : LiveSeqContract
{
    private ILiveSeq? _seq;

    protected override ILiveSeq Seq => _seq!;

    [SetUp]
    public void CreateSeq() => _seq = new InMemoryLiveSeq(Clock);
}

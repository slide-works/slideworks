using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Tests.Playbooks;

// C4: the one place a playbook's parts become the prompt an agent reads. Pure, so these tests call it directly.
[TestFixture]
public class PromptJoinTests
{
    private const string HEADER = "This prompt is joined from {0} parts. Follow all of them; where they disagree, the later part wins.\n\n";

    private static ResolvedPart Own(string text) => new(PlaybookPartKind.Prompt, null, null, null, null, null, null, null, text, null);

    private static ResolvedPart Page(string shortName, string text, string? owner = null, long revision = 3)
        => new(PlaybookPartKind.Page, "pg_" + shortName, shortName, shortName.ToUpperInvariant(), null, owner, Visibility.Public, revision, text, null);

    private static ResolvedPart Missing(string shortName, string name, string why, string since, string? owner = null)
        => new(PlaybookPartKind.Page, "pg_" + shortName, shortName, name, null, owner, null, null, null, new ResolvedPartMissing(why, since));

    [Test]
    public void Join_WhenOnlyOwnText_ShouldReturnItVerbatim()
    {
        PromptJoin.From([Own("## Slides\n1. Title.\n")]).ShouldBe("## Slides\n1. Title.\n");
    }

    [Test]
    public void Join_WhenPagesAndOwnText_ShouldNumberAndLabelEachPart()
    {
        var text = PromptJoin.From([Page("one", "First."), Page("two", "Second.", "Mira Okafor", 9), Own("Mine."), Page("three", "Third.")]);

        text.ShouldBe(string.Format(HEADER, 4)
            + "<!-- part 1 · page one · yours · revision 3 -->\nFirst.\n\n"
            + "<!-- part 2 · page two · by Mira Okafor · revision 9 -->\nSecond.\n\n"
            + "<!-- part 3 · this playbook's own text -->\nMine.\n\n"
            + "<!-- part 4 · page three · yours · revision 3 -->\nThird.\n\n");
    }

    [Test]
    public void Join_WhenOwnTextEmpty_ShouldLeaveItOutAndNotCountIt()
    {
        var text = PromptJoin.From([Page("one", "First."), Own(""), Page("two", "Second.")]);

        text.ShouldBe(string.Format(HEADER, 2)
            + "<!-- part 1 · page one · yours · revision 3 -->\nFirst.\n\n"
            + "<!-- part 2 · page two · yours · revision 3 -->\nSecond.\n\n");
    }

    [Test]
    public void Join_WhenPartPrivate_ShouldSayMissingAndName()
    {
        var text = PromptJoin.From([Page("one", "First."), Missing("gone", "Gone page", "private", "16 Dec 2026", "Sam Rivera")]);

        text.ShouldBe(string.Format(HEADER, 2)
            + "<!-- part 1 · page one · yours · revision 3 -->\nFirst.\n\n"
            + "<!-- part 2 · page gone · by Sam Rivera -->\nThis part is missing: its owner made the page private on 16 Dec 2026. Build without it, and tell the person at the end that part 2 (Gone page) was skipped.\n\n");
    }

    [Test]
    public void Join_WhenPartDeleted_ShouldSayDeleted()
    {
        var text = PromptJoin.From([Missing("gone", "Gone page", "deleted", "3 Dec 2026"), Own("Mine.")]);

        text.ShouldBe(string.Format(HEADER, 2)
            + "<!-- part 1 · page gone · yours -->\nThis part is missing: its owner deleted the page on 3 Dec 2026. Build without it, and tell the person at the end that part 1 (Gone page) was skipped.\n\n"
            + "<!-- part 2 · this playbook's own text -->\nMine.\n\n");
    }

    [Test]
    public void Join_WhenMissingPartInTheMiddle_ShouldKeepNumberingAcrossIt()
    {
        var text = PromptJoin.From([Page("one", "First."), Missing("gone", "Gone page", "private", "1 Dec 2026"), Page("three", "Third.")]);

        text.ShouldContain("<!-- part 2 · page gone · yours -->");
        text.ShouldContain("part 2 (Gone page) was skipped.");
        text.ShouldContain("<!-- part 3 · page three · yours · revision 3 -->\nThird.");
        text.ShouldStartWith(string.Format(HEADER, 3));
    }

    [Test]
    public void Join_WhenPartNotShared_ShouldSayOnlyItsNumber()
    {
        var hidden = Missing("gone", "Gone page", "notShared", "1 Dec 2026", "Sam Rivera") with { ShortName = null, Name = null, Missing = new ResolvedPartMissing("notShared", null) };

        var text = PromptJoin.From([Page("one", "First."), hidden]);

        text.ShouldBe(string.Format(HEADER, 2)
            + "<!-- part 1 · page one · yours · revision 3 -->\nFirst.\n\n"
            + "<!-- part 2 -->\nThis part is a page you can't open. Build without it, and tell the person at the end that part 2 was skipped.\n\n");
    }
}

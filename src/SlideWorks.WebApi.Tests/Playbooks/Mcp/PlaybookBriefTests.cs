using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Mcp;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// PlaybookBrief.From is pure, so these read its Markdown and steps straight from the sprint-review sample.
[TestFixture]
public class PlaybookBriefTests
{
    private static readonly PlaybookTemplateView _usable = new("tpl_Tq8mW2xK5nRb", "Team updates", true, null);

    private static PlaybookEditorView Sample => PlaybookScreenShapes.Sample<PlaybookEditorView>(PlaybookScreenShapes.EDITOR_FILE);

    [Test]
    public void From_WhenSprintReviewIsYours_ShouldWriteTheWholeBrief()
    {
        var playbook = Sample with { Template = _usable, Owner = null };

        var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(playbook, "yours"));

        markdown.ShouldBe($"""
            # Playbook: Sprint review  (sprint-review · pbk_7Hq2xVm4Tn8K · revision 7)
            Yours.

            The end-of-sprint deck for stakeholders: what shipped, what slipped, what's next

            ## How to run it

            1. Match the inputs below to what the person asked. Ask for every missing required input in one message. Don't guess one, and don't use the example as a value.
            2. Go ahead without missing optional inputs. When you finish, say which ones you left out.
            3. Gather the data the prompt asks for with your own tools. SlideWorks can't reach them. If one the prompt names is missing, follow the prompt's fallback, or tell the person and ask how to go on.
            4. Call create_deck with template "tpl_Tq8mW2xK5nRb" (the template's ref, not its name; it is Team updates), then build the slides the prompt describes.
            5. Run check_deck. Fix every error and warning.
            6. Give the person the deck's link.

            ## Inputs

            | name | required | description | example |
            | --- | --- | --- | --- |
            | sprint | yes | The sprint to review, by name | Sprint 10 |
            | quarter | yes | The quarter, for the subtitle | Q4 2026 |
            | team | no | Only this team's items | Payments |
            | highlights | no | Anything to call out first | New billing |

            ## Template

            Team updates (tpl_Tq8mW2xK5nRb). You can use it.

            ## Prompt

            {playbook.Prompt}

            """.ReplaceLineEndings("\n"));
        steps.Count.ShouldBe(6);
        steps[3].ShouldBe("Call create_deck with template \"tpl_Tq8mW2xK5nRb\" (the template's ref, not its name; it is Team updates), then build the slides the prompt describes.");
    }

    [Test]
    public void From_WhenTemplateUsable_ShouldNameItInStepFour()
    {
        var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Template = _usable }, "shared"));

        steps[3].ShouldContain("template \"tpl_Tq8mW2xK5nRb\"");
        steps[3].ShouldNotContain("template \"Team updates\"");
        markdown.ShouldContain("By Sam Rivera, shared with you.");
        markdown.ShouldContain("Team updates (tpl_Tq8mW2xK5nRb). You can use it.");
    }

    [TestCase("notShared", "it isn't shared with you")]
    [TestCase("archived", "it is archived")]
    [TestCase("missing", "it no longer exists")]
    public void From_WhenTemplateUnusable_ShouldTellAgentToLeaveTemplateOut(string reason, string words)
    {
        var template = new PlaybookTemplateView("tpl_Nw1kickoff9", "Northwind kickoff", false, reason);

        var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Template = template }, "shared"));

        steps[3].ShouldContain("leave template out");
        steps[3].ShouldContain("Tell the person their deck isn't on Northwind kickoff and why.");
        steps[3].ShouldNotContain("tpl_Nw1kickoff9");
        markdown.ShouldContain($"Northwind kickoff (tpl_Nw1kickoff9). You can't use it: {words}. Leave template out of create_deck");
    }

    [Test]
    public void From_WhenNoTemplate_ShouldSayTheDefaultIsUsed()
    {
        var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Template = null }, "yours"));

        steps[3].ShouldContain("without the template argument");
        markdown.ShouldContain("## Template\n\nNone. create_deck uses the default template.\n");
    }

    [Test]
    public void From_WhenInputs_ShouldTableThemInOrder()
    {
        PlaybookInput[] inputs =
        [
            new("zeta", "Last by name, first here", true, "z"),
            new("alpha", "Has a | pipe\nand a line break", false, "a"),
        ];

        var (markdown, _) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Inputs = inputs }, "yours"));

        markdown.ShouldContain("| zeta | yes | Last by name, first here | z |\n| alpha | no | Has a \\| pipe and a line break | a |\n");
    }

    [Test]
    public void From_WhenCellHasBackslashBeforePipe_ShouldEscapeTheBackslashFirst()
    {
        PlaybookInput[] inputs = [new("path", @"Ends in \| here", true, "x")];

        var (markdown, _) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Inputs = inputs }, "yours"));

        markdown.ShouldContain(@"| path | yes | Ends in \\\| here | x |");
    }

    [Test]
    public void From_WhenTemplateReasonUnknown_ShouldThrow()
    {
        var template = new PlaybookTemplateView("tpl_x", "X", false, "weird");

        Should.Throw<InvalidOperationException>(() => PlaybookBrief.From(new PlaybookBriefInput(Sample with { Template = template }, "yours")));
    }

    [Test]
    public void From_WhenNoInputs_ShouldSaySoAndKeepThePromptVerbatim()
    {
        var prompt = "## Who\nLine one.\n\n```\n| not | a table |\n```";

        var (markdown, _) = PlaybookBrief.From(new PlaybookBriefInput(Sample with { Inputs = [], Prompt = prompt }, "yours"));

        markdown.ShouldContain("## Inputs\n\nThis playbook takes no inputs.\n");
        markdown.ShouldNotContain("| name |");
        markdown.ShouldEndWith("## Prompt\n\n" + prompt + "\n");
    }
}

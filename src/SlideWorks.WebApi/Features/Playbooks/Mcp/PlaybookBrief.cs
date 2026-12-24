using System.Text;
using SlideWorks.WebApi.Features.Playbooks.Views;

using SlideWorks.WebApi.Features.Pages.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The Markdown brief get_playbook gives an agent, and the steps it lists: the run steps SlideWorks writes (the same for
// every playbook except the template step, which names it, and the files step, only when there are files), the inputs table, the template, the files and the owner's prompt verbatim.
// Pure: no I/O. The template step passes the template's ref to create_deck, never its display name, or leaves template out when the
// reader cannot use it (D10).
public static class PlaybookBrief
{
    private const string SHARED_SHORT_NAME = "Pages here share a short name, so a folder ends in a number. get_page_file doesn't know it: save those files at the path in this table, changing the path after -o in the curl line.";

    public static (string Markdown, IReadOnlyList<string> Steps) From(PlaybookBriefInput input)
    {
        var playbook = input.Playbook;
        var folders = input.Files;
        string[] steps =
        [
            "Match the inputs below to what the person asked. Ask for every missing required input in one message. Don't guess one, and don't use the example as a value.",
            "Go ahead without missing optional inputs. When you finish, say which ones you left out.",
            "Gather the data the prompt asks for with your own tools. SlideWorks can't reach them. If one the prompt names is missing, follow the prompt's fallback, or tell the person and ask how to go on.",
            .. folders.Count > 0 ? [BriefSteps.Files("playbook")] : Array.Empty<string>(),
            BriefSteps.IMAGES,
            TemplateStep(playbook.Template),
            "Run check_deck. Fix every error and warning.",
            "Give the person the deck's link.",
        ];

        var text = new StringBuilder();
        text.Append($"# Playbook: {playbook.Name}  ({playbook.ShortName} · {playbook.Id} · revision {playbook.Revision})\n");
        var how = input.Source == "shared" ? "shared with you" : "public";
        text.Append(input.Source == "yours" ? "Yours.\n" : $"By {playbook.Owner}, {how}.\n");
        text.Append($"\n{playbook.Purpose}\n");
        text.Append("\n## How to run it\n\n");
        for (var i = 0; i < steps.Length; i++)
        {
            text.Append($"{i + 1}. {steps[i]}\n");
        }

        text.Append("\n## Inputs\n\n");
        if (playbook.Inputs.Count == 0)
        {
            text.Append("This playbook takes no inputs.\n");
        }
        else
        {
            text.Append("| name | required | description | example |\n| --- | --- | --- | --- |\n");
            foreach (var item in playbook.Inputs)
            {
                text.Append($"| {Cell(item.Name)} | {(item.Required ? "yes" : "no")} | {Cell(item.Description)} | {Cell(item.Example)} |\n");
            }
        }

        text.Append($"\n## Template\n\n{TemplateText(playbook.Template)}\n");
        if (folders.Count > 0)
        {
            text.Append($"\n## Files\n\n{PageFileTable.From([.. folders.Values])}");
            // get_page_file knows a file's page, not the playbook, so its path lacks the number.
            if (folders.Any(f => f.Value.Folder != input.Parts.First(p => p.PageId == f.Key).ShortName))
            {
                text.Append($"\n{SHARED_SHORT_NAME}\n");
            }
        }
        var names = folders.ToDictionary(f => f.Key, f => f.Value.Folder);
        text.Append($"\n## Prompt\n\n{PromptJoin.From(input.Parts, names)}\n");
        return (text.ToString(), steps);
    }

    private static string TemplateStep(PlaybookTemplateView? template) => template switch
    {
        null => "Call create_deck without the template argument, so the deck uses the default template, then build the slides the prompt describes.",
        { Usable: true } => $"Call create_deck with template \"{template.Ref}\" (the template's ref, not its name; it is {template.Name}), then build the slides the prompt describes.",
        _ => $"Call create_deck and leave template out, so the deck uses the default template, then build the slides the prompt describes. Tell the person their deck isn't on {template.Name} and why.",
    };

    private static string TemplateText(PlaybookTemplateView? template) => template switch
    {
        null => "None. create_deck uses the default template.",
        { Usable: true } => $"{template.Name} ({template.Ref}). You can use it.",
        _ => $"{template.Name} ({template.Ref}). You can't use it: {Reason(template.Reason)}. Leave template out of create_deck so the deck uses the default, and tell the person their deck isn't on {template.Name} and why.",
    };

    private static string Reason(string? reason) => reason switch
    {
        "notShared" => "it isn't shared with you",
        "archived" => "it is archived",
        "missing" => "it no longer exists",
        _ => throw new InvalidOperationException($"Unknown template reason '{reason}'; add its wording to PlaybookBrief."),
    };

    private static string Cell(string value) => value.Replace("\\", "\\\\").Replace("|", "\\|").Replace("\r", " ").Replace("\n", " ");
}

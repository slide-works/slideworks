using System.Text;
using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The Markdown brief get_playbook gives an agent, and the steps it lists: the run steps SlideWorks writes (the same for
// every playbook except step 4, which names the template), the inputs table, the template and the owner's prompt verbatim.
// Pure: no I/O. Step 4 passes the template's ref to create_deck, never its display name, or leaves template out when the
// reader cannot use it (D10).
public static class PlaybookBrief
{
    public static (string Markdown, IReadOnlyList<string> Steps) From(PlaybookBriefInput input)
    {
        var playbook = input.Playbook;
        var steps = new[]
        {
            "Match the inputs below to what the person asked. Ask for every missing required input in one message. Don't guess one, and don't use the example as a value.",
            "Go ahead without missing optional inputs. When you finish, say which ones you left out.",
            "Gather the data the prompt asks for with your own tools. SlideWorks can't reach them. If one the prompt names is missing, follow the prompt's fallback, or tell the person and ask how to go on.",
            TemplateStep(playbook.Template),
            "Run check_deck. Fix every error and warning.",
            "Give the person the deck's link.",
        };

        var text = new StringBuilder();
        text.Append($"# Playbook: {playbook.Name}  ({playbook.ShortName} · {playbook.Id} · revision {playbook.Revision})\n");
        text.Append(input.Source == "yours" ? "Yours.\n" : $"By {playbook.Owner}, shared with you.\n");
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
        text.Append($"\n## Prompt\n\n{playbook.Prompt}\n");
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

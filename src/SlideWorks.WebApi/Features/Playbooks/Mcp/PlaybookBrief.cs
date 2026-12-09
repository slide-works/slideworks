namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The Markdown brief get_playbook gives an agent, and the steps it lists.
public static class PlaybookBrief
{
    // TODO: the full brief replaces this heading-only stub
    public static (string Markdown, IReadOnlyList<string> Steps) From(PlaybookBriefInput input)
        => ($"# Playbook: {input.Playbook.Name}", []);
}

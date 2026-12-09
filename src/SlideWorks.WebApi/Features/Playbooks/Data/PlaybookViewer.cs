namespace SlideWorks.WebApi.Features.Playbooks.Data;

// A named viewer of a playbook, or someone who added a link-shared one to their playbooks (D22). The email is lower-case.
public class PlaybookViewer
{
    public required string PlaybookId { get; set; }

    public required string Email { get; set; }
}

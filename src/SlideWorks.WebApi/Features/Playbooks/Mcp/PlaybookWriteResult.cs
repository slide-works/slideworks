namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// create_playbook and update_playbook: the playbook's id, its new revision and its address in the app.
public sealed record PlaybookWriteResult(string Playbook, long Revision, string Url);

namespace SlideWorks.WebApi.Features.Playbooks;

// The codes of a PlaybookRefusedException, as they appear on the wire and in MCP tool errors.
public static class PlaybookErrorCodes
{
    public const string NAME_INVALID = "name_invalid";
    public const string SHORT_NAME_INVALID = "short_name_invalid";
    public const string SHORT_NAME_TAKEN = "short_name_taken";
    public const string PURPOSE_INVALID = "purpose_invalid";
    public const string PROMPT_INVALID = "prompt_invalid";
    public const string INPUTS_INVALID = "inputs_invalid";
    public const string TEMPLATE_UNKNOWN = "template_unknown";

    // Someone a playbook is shared with tries to change it. A stranger gets 404 instead; 403 is not used.
    public const string NOT_OWNER = "not_owner";

    // The playbook changed after the caller read it. Answered as 409, every other code as 400.
    public const string REVISION_STALE = "revision_stale";
}

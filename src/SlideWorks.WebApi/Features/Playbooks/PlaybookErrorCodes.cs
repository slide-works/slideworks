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

    // A bad parts list, a page the caller can't use, and a Public playbook that would use private pages (SW-1430 C3).
    public const string PARTS_INVALID = "parts_invalid";
    public const string PAGE_UNKNOWN = "page_unknown";
    public const string PRIVATE_PAGES = "private_pages";

    // A page that isn't Public, added to a Public playbook by a save that may not publish it: no makePagesPublic offer.
    public const string PUBLIC_PAGES_ONLY = "public_pages_only";

    // Someone who can see a playbook tries to change it. A stranger gets 404 instead; 403 is not used.
    public const string NOT_OWNER = "not_owner";

    // The playbook changed after the caller read it. Answered as 409, every other code as 400.
    public const string REVISION_STALE = "revision_stale";
}

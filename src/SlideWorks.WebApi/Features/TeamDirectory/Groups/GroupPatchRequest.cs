namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// The PatchOp body of RFC 7644 section 3.5.2.
public sealed record GroupPatchRequest(IReadOnlyList<GroupPatchOperation?>? Operations);
